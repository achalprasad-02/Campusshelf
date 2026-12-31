/**
 * Book covers — round 4: work-level cover_i probing.
 *
 * Lesson from rounds 1-3: ISBN-keyed cover URLs on covers.openlibrary.org
 * mostly 302-redirect to archive.org, which this sandbox cannot reach
 * (connection refused). But SOME same-work documents on Open Library keep
 * their cover directly on the covers host (a plain 200) — the Horowitz
 * "Fundamentals of Data Structures" 1976 original proved this today.
 *
 * Strategy per still-uncovered visible book:
 *   1. openlibrary.org/search.json (metadata host, unthrottled) — collect
 *      EVERY same-work document's cover_i (title+author matched strictly).
 *   2. Probe each cover_i on the covers host, politely paced (8s), skipping
 *      archive.org-redirected ones, backing off on 429.
 *   3. First 200 image wins: saved to /covers/olid<cover_i>.jpg with
 *      honest provenance naming the exact printing found.
 *
 * Provenance rule: the OL doc's title/author/year/publisher are recorded in
 * the book's coverSource so a librarian can audit the match later.
 *
 * FALSE-POSITIVE LESSONS (fixed by hand on the run date — do not re-add):
 *   - olid1751809 "Health Psychology in Practice" (edited volume, Michie &
 *     Abraham) matched Abraham & Conner's "Health Psychology" only via the
 *     co-editor's first-name token → different book, placeholder kept.
 *   - olid2394343 the OL work doc titled "Health Psychology" carries a cover
 *     image of "Essential Readings in Health Psychology" (Ogden, ed.) — the
 *     cover content, not the doc title, decides → placeholder kept.
 * The cover image must show the catalogue title (or the same work under its
 * fuller printing title); an edited/anthology volume is a different book.
 *
 * Run: bun scripts/covers-round4.ts
 */
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "node:fs";

const db = new PrismaClient();
const COVERS_DIR = "public/covers";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- same-work matcher (identical rules to book-covers.ts) ---------- */

function normTitle(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function ourNameTokens(author: string): string[] {
  return author
    .split(/,| and | & /i)
    .map((p) => p.trim().split(/\s+/)[0] ?? "")
    .map((t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, ""))
    .filter((t) => t.length >= 3);
}

function isSameBook(candTitle: string, candAuthors: string[], title: string, author: string): boolean {
  const a = normTitle(title);
  const b = normTitle(candTitle);
  if (!a || !b) return false;
  const titleOk =
    a === b ||
    (a.length >= 8 && b.startsWith(a)) ||
    (b.length >= 8 && a.startsWith(b));
  if (!titleOk) return false;
  const ours = ourNameTokens(author);
  if (ours.length === 0) return false;
  const theirs = candAuthors.join(" ").normalize("NFD").toLowerCase();
  return ours.some((t) => theirs.includes(t));
}

/* ---------- metadata host ---------- */

type OlDoc = {
  title: string;
  author_name?: string[];
  cover_i?: number;
  first_publish_year?: number;
  publisher?: string[];
  edition_count?: number;
};

async function searchOlDocs(query: string): Promise<OlDoc[]> {
  const u = new URL("https://openlibrary.org/search.json");
  u.searchParams.set("q", query);
  u.searchParams.set("fields", "title,author_name,cover_i,first_publish_year,publisher,edition_count");
  u.searchParams.set("limit", "12");
  const res = await fetch(u, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) return [];
  const json = (await res.json()) as { docs?: OlDoc[] };
  return json.docs ?? [];
}

/* ---------- polite covers-host fetching ---------- */

let lastCoverRequest = 0;

async function probeCoverId(coverId: number): Promise<Buffer | null | "throttled" | "archive"> {
  const url = `https://covers.openlibrary.org/b/id/${coverId}-M.jpg?default=false`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const gap = Date.now() - lastCoverRequest;
    if (gap < 8000) await sleep(8000 - gap);
    lastCoverRequest = Date.now();
    let res: Response;
    try {
      res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(25000) });
    } catch {
      await sleep(15000);
      continue;
    }
    if (res.status === 200) {
      const type = res.headers.get("content-type") ?? "";
      const buf = Buffer.from(await res.arrayBuffer());
      if (type.startsWith("image/") && buf.length >= 1000) return buf;
      return null;
    }
    if (res.status === 302 || res.status === 301) {
      const loc = res.headers.get("location") ?? "";
      if (loc.includes("archive.org")) return "archive";
      return null;
    }
    if (res.status === 429 || res.status >= 500) {
      console.log(`    … ${res.status}, waiting 60s (attempt ${attempt + 1})`);
      await sleep(60000);
      continue;
    }
    return null; /* 404 etc. */
  }
  return "throttled";
}

/* ---------- main ---------- */

const TIME_BUDGET_MS = 40 * 60 * 1000;
const started = Date.now();

async function main() {
  const books = await db.book.findMany({
    where: { catalogueHidden: false, OR: [{ coverImage: null }, { coverImage: "" }] },
    select: { id: true, isbn: true, title: true, author: true, publisher: true },
    orderBy: { title: "asc" },
  });
  console.log(`uncovered visible books: ${books.length}`);

  let saved = 0;
  for (const b of books) {
    if (Date.now() - started > TIME_BUDGET_MS) {
      console.log("time budget reached — rerun to continue");
      break;
    }
    const lead = b.author.split(/,| and /)[0]!.trim();
    const q = `"${b.title}" ${lead}`;
    let docs: OlDoc[] = [];
    try {
      docs = await searchOlDocs(q);
    } catch {
      docs = [];
    }
    await sleep(2500);

    const sameWork = docs.filter((d) => d.cover_i && isSameBook(d.title ?? "", d.author_name ?? [], b.title, b.author));
    if (sameWork.length === 0) {
      console.log(`? ${b.title.slice(0, 55)} — no same-work OL doc with cover_i`);
      continue;
    }
    console.log(`\n== ${b.title.slice(0, 55)} — ${sameWork.length} same-work doc(s) with cover_i`);

    let done = false;
    for (const doc of sameWork.slice(0, 8)) {
      const r = await probeCoverId(doc.cover_i!);
      if (r === "throttled") {
        console.log("    … covers host still throttled — next book");
        break;
      }
      if (r === "archive" || !r) continue;
      const filename = `olid${doc.cover_i}`;
      writeFileSync(`${COVERS_DIR}/${filename}.jpg`, r);
      const printing = [
        doc.title,
        doc.first_publish_year ? `first published ${doc.first_publish_year}` : null,
        doc.publisher?.[0] ? `OL publisher: ${doc.publisher[0]}` : null,
      ]
        .filter(Boolean)
        .join("; ");
      const source = `Open Library Covers API (same work — OL doc: ${printing})`;
      await db.book.update({
        where: { id: b.id },
        data: { coverImage: `/covers/${filename}.jpg`, coverSource: source, coverIsbn: null },
      });
      console.log(`   + SAVED ${filename} (${r.length}B) — ${doc.title}`);
      saved++;
      done = true;
      break;
    }
    if (!done) console.log(`   = no directly-served cover among ${sameWork.length} doc(s) — placeholder kept`);
  }
  console.log(`\ndone: ${saved} covers saved this run`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
