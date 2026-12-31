/**
 * Book cover fetcher — genuine publisher covers, never guessed.
 *
 * Two metadata services are used, exactly as the catalogue improvement brief
 * requires (rate-limit friendly: ~1 request/second, no bulk crawling):
 *
 *   1. Open Library Covers API  — ISBN-based lookup first
 *      https://covers.openlibrary.org/b/isbn/<ISBN>-M.jpg
 *
 *   2. Google Books API         — ISBN query first, then exact title+author
 *      https://www.googleapis.com/books/v1/volumes?q=isbn:<ISBN>
 *      https://www.googleapis.com/books/v1/volumes?q=intitle:<t>+inauthor:<a>
 *      Cover taken only from the returned `imageLinks` of a volume whose
 *      title matches ours and whose author list contains one of our authors.
 *
 * Pass structure
 *   A. every ISBN-carrying catalogue book without a local cover:
 *        A1. Open Library ISBN cover
 *        A2. Google Books ISBN query -> imageLinks
 *   B. books still uncovered:
 *        B1. Open Library search (exact title+author) -> any registered ISBN
 *        B2. Google Books intitle+inauthor search -> imageLinks
 *   C. genuine books without an ISBN: B1/B2 with strict same-work matching
 *
 * Same-work matching is strict everywhere: normalised title containment AND
 * an author-surname overlap. A candidate that fails either check is skipped —
 * a similar-looking book or a different author's edition is never used.
 *
 * Books for which no verified cover can be found intentionally keep the
 * neutral CampusShelf placeholder — no stock photo, no unrelated cover, no
 * generated artwork is ever shown for a real title.
 *
 * Every saved cover records provenance in the book record:
 *   coverImage (local URL), coverSource (service), coverIsbn (ISBN actually used)
 *
 * Run: bun scripts/book-covers.ts
 */
import { PrismaClient } from "@prisma/client";
import { existsSync, writeFileSync } from "node:fs";

const db = new PrismaClient();
const COVERS_DIR = "public/covers";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function normTitle(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/* surnames / distinctive name tokens from our author field */
function ourNameTokens(author: string): string[] {
  return author
    .split(/,| and | & /i)
    .map((p) => p.trim().split(/\s+/)[0] ?? "")
    .map((t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, ""))
    .filter((t) => t.length >= 3);
}

/* Same-book check: normalised title containment + an author-token overlap. */
function isSameBook(candTitle: string, candAuthors: string[], title: string, author: string): boolean {
  const a = normTitle(title);
  const b = normTitle(candTitle);
  if (!a || !b) return false;
  const titleOk =
    a === b ||
    (a.length >= 8 && b.startsWith(a)) || /* candidate title = ours + edition suffix */
    (b.length >= 8 && a.startsWith(b));
  if (!titleOk) return false;
  const ours = ourNameTokens(author);
  if (ours.length === 0) return false;
  const theirs = candAuthors.join(" ").normalize("NFD").toLowerCase();
  return ours.some((t) => theirs.includes(t));
}

/* ---------- Open Library ---------- */

async function fetchOlCover(isbn: string): Promise<boolean> {
  const res = await fetch(
    `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`,
    { redirect: "follow", signal: AbortSignal.timeout(25000) },
  );
  if (res.status !== 200) return false; /* 404 = no cover registered */
  const type = res.headers.get("content-type") ?? "";
  const buf = Buffer.from(await res.arrayBuffer());
  if (!type.startsWith("image/") || buf.length < 1000) return false;
  writeFileSync(`${COVERS_DIR}/${isbn}.jpg`, buf);
  return true;
}

type OlDoc = { title: string; author_name?: string[]; isbn?: string[]; cover_i?: number };

async function searchOl(title: string, author: string): Promise<OlDoc[]> {
  const u = new URL("https://openlibrary.org/search.json");
  u.searchParams.set("title", title);
  u.searchParams.set("author", author);
  u.searchParams.set("fields", "title,author_name,isbn,cover_i");
  u.searchParams.set("limit", "5");
  const res = await fetch(u, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) return [];
  const json = (await res.json()) as { docs?: OlDoc[] };
  return json.docs ?? [];
}

/* ---------- Google Books ---------- */

type GbVolume = {
  id: string;
  volumeInfo?: {
    title?: string;
    authors?: string[];
    imageLinks?: Record<string, string>;
  };
};

type GbHit = { title: string; authors: string[]; image: string; isbn?: string };

/* upgrade the returned thumbnail to a larger zoom when the server allows it */
function imageCandidates(link: string): string[] {
  const https = link.replace("http://", "https://").replace("&edge=curl", "");
  const out: string[] = [];
  for (const zoom of ["3", "2", "1"]) {
    out.push(https.replace(/zoom=\d/, `zoom=${zoom}`));
  }
  return out;
}

async function googleQuery(query: string): Promise<GbHit[]> {
  const u = new URL("https://www.googleapis.com/books/v1/volumes");
  u.searchParams.set("q", query);
  u.searchParams.set("maxResults", "5");
  const res = await fetch(u, { signal: AbortSignal.timeout(25000) });
  if (!res.ok) return [];
  const json = (await res.json()) as { items?: GbVolume[] };
  const hits: GbHit[] = [];
  for (const v of json.items ?? []) {
    const info = v.volumeInfo;
    const links = info?.imageLinks ?? {};
    const img = links.thumbnail ?? links.smallThumbnail;
    if (info?.title && img) {
      hits.push({ title: info.title, authors: info.authors ?? [], image: img });
    }
  }
  return hits;
}

async function fetchGbCover(hit: GbHit, filename: string): Promise<boolean> {
  for (const url of imageCandidates(hit.image)) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (res.status !== 200) continue;
      const type = res.headers.get("content-type") ?? "";
      const buf = Buffer.from(await res.arrayBuffer());
      if (!type.startsWith("image/") || buf.length < 3000) continue;
      writeFileSync(`${COVERS_DIR}/${filename}.jpg`, buf);
      return true;
    } catch {
      /* try next candidate */
    }
  }
  return false;
}

/* ---------- persistence ---------- */

async function saveCover(
  bookId: string,
  filename: string,
  source: string,
  usedIsbn: string | null,
): Promise<void> {
  await db.book.update({
    where: { id: bookId },
    data: {
      coverImage: `/covers/${filename}.jpg`,
      coverSource: source,
      coverIsbn: usedIsbn,
    },
  });
  fetched++;
}

/* ---------- main ---------- */

let fetched = 0;

async function matchWorkCover(
  b: { id: string; title: string; author: string },
  ownIsbn: string | null,
): Promise<boolean> {
  /* B1 — Open Library search: same work, try every registered ISBN */
  try {
    const docs = await searchOl(b.title, b.author);
    for (const doc of docs) {
      if (!isSameBook(doc.title ?? "", doc.author_name ?? [], b.title, b.author)) continue;
      const candidates = [ownIsbn, ...(doc.isbn ?? [])]
        .filter((i): i is string => !!i)
        .map((i) => i.replace(/[^0-9Xx]/g, ""))
        .filter((i) => i.length >= 10);
      const tried = new Set<string>();
      for (const isbn of candidates) {
        if (tried.has(isbn)) continue;
        tried.add(isbn);
        await sleep(1100); /* Open Library covers rate-limit courtesy */
        let ok = false;
        try {
          ok = await fetchOlCover(isbn);
        } catch {
          ok = false;
        }
        if (ok) {
          await saveCover(b.id, isbn, "Open Library Covers API (same work, matching printing)", isbn);
          console.log(`+ ${isbn} (OL work match)  ${b.title.slice(0, 60)}`);
          return true;
        }
      }
    }
  } catch {
    /* network hiccup — fall through to Google Books */
  }

  /* B2 — Google Books intitle+inauthor -> imageLinks */
  try {
    const t = b.title.replace(/[":']/g, " ").trim();
    const a = b.author.split(/,| and /)[0]!.trim();
    const q = `intitle:"${t}" inauthor:"${a}"`;
    const hits = await googleQuery(q);
    for (const hit of hits) {
      if (!isSameBook(hit.title, hit.authors, b.title, b.author)) continue;
      const filename = ownIsbn ?? `gb-${b.id.slice(-8)}`;
      const ok = await fetchGbCover(hit, filename);
      await sleep(300);
      if (ok) {
        await saveCover(b.id, filename, "Google Books API (title+author match)", ownIsbn);
        console.log(`+ ${filename} (GB work match)  ${b.title.slice(0, 60)}`);
        return true;
      }
    }
  } catch {
    /* network hiccup — leave the neutral placeholder */
  }
  return false;
}

async function main() {
  const books = await db.book.findMany({
    where: { catalogueHidden: false, OR: [{ coverImage: null }, { coverImage: "" }] },
    select: { id: true, isbn: true, title: true, author: true, coverImage: true },
    orderBy: { title: "asc" },
  });

  /* ---------- A1/A2: books with an ISBN ---------- */
  const withIsbn = books.filter((b) => b.isbn);
  const noIsbn = books.filter((b) => !b.isbn);

  for (const b of withIsbn) {
    const isbn = b.isbn!;
    let done = false;

    /* A1 — Open Library exact-ISBN cover */
    try {
      if (await fetchOlCover(isbn)) {
        await saveCover(b.id, isbn, "Open Library Covers API (ISBN match)", isbn);
        console.log(`+ ${isbn} (OL isbn)  ${b.title.slice(0, 60)}`);
        done = true;
      }
    } catch {
      done = false;
    }
    await sleep(1100);
    if (done) continue;

    /* A2 — Google Books ISBN query */
    try {
      const hits = await googleQuery(`isbn:${isbn}`);
      for (const hit of hits) {
        if (!isSameBook(hit.title, hit.authors, b.title, b.author)) continue;
        if (await fetchGbCover(hit, isbn)) {
          await saveCover(b.id, isbn, "Google Books API (ISBN match)", isbn);
          console.log(`+ ${isbn} (GB isbn)  ${b.title.slice(0, 60)}`);
          done = true;
          break;
        }
      }
    } catch {
      done = false;
    }
    await sleep(300);
    if (done) continue;

    /* B1/B2 — same work, any edition */
    done = await matchWorkCover(b, isbn);
    if (!done) {
      console.log(`? ${isbn}  ${b.title.slice(0, 60)} — no verified cover, CampusShelf placeholder`);
    }
    await sleep(300);
  }

  /* ---------- C: genuine books without an ISBN (strict work match only) ---------- */
  for (const b of noIsbn) {
    const done = await matchWorkCover(b, null);
    if (!done) {
      console.log(`? (no isbn)  ${b.title.slice(0, 60)} — CampusShelf placeholder`);
    }
    await sleep(300);
  }

  console.log(`done: ${fetched} new covers this run`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
