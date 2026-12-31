/**
 * Book covers — round 3 (network-constrained day).
 *
 * Situation on the run date:
 *   - Google Books API is quota-blocked for this IP (daily quota), and
 *     books.google.com serves a captcha — no Google source today.
 *   - covers.openlibrary.org rate-limits this IP (429) unless paced very
 *     gently, and some covers 302-redirect to archive.org, which this
 *     sandbox cannot reach (connection refused). Those candidates are
 *     skipped honestly; the book keeps its CampusShelf placeholder.
 *
 * Strategy:
 *   1. Resolve each still-uncovered visible book on openlibrary.org/search.json
 *      (the metadata host — not throttled) to cover_i + registered ISBNs.
 *   2. Fetch covers from covers.openlibrary.org politely:
 *        - ≥8s between cover requests
 *        - on 429 wait 60s (max 3 tries per candidate, then move on)
 *        - on 302 to archive.org, skip (unreachable today)
 *   3. Strict same-work matching everywhere (title containment + author
 *      token overlap). The 14 hand-verified entries from manual-covers.ts
 *      keep their documented candidate ISBNs and provenance strings.
 *   4. Provenance persisted exactly as before: coverImage / coverSource /
 *      coverIsbn. No cover found -> placeholder stays, nothing invented.
 *
 * Run: bun scripts/covers-round3.ts
 */
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "node:fs";

const db = new PrismaClient();
const COVERS_DIR = "public/covers";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- hand-verified entries carried over from manual-covers.ts ---------- */

type Manual = { id: string; isbn: string | null; candidates: string[]; why: string };

const manual: Manual[] = [
  {
    id: "cmxamc9f300y7kz6w8p1n06pg", // Programming in ANSI C — Balaguruswamy (TMH, 7th)
    isbn: null,
    candidates: ["9789339219666", "0070681821", "9780070681828", "0070534772"],
    why: "OL 'Programming in ANSI C' by E. Balagurusamy — same work; Balaguruswamy/Balagurusamy are print variants of the same author",
  },
  {
    id: "cmxamc9hi010dkz6weezs3mil", // Basic Electrical Engineering — Kothari & Nagrath (TMH, 4th)
    isbn: null,
    candidates: ["9789352606467", "9352606469"],
    why: "OL 'Basic Electrical Engineering 3rd Edition' by KOTHARI (McGraw) — same work by the same authors, different printing",
  },
  {
    id: "cmxamc9dm00wdkz6w82hx7mo3", // A Textbook of Engineering Mathematics — Bali & Goyal (Laxmi, 10th)
    isbn: null,
    candidates: ["9788170089926", "8170089921"],
    why: "OL 'A Textbook Of Engineering Mathematics' by N.P. Bali & Manish Goyal (Laxmi) — exact work and both authors",
  },
  {
    id: "cmxamc9gw00zjkz6wnmkw08ty", // Engineering Mechanics — Bhavikatti (New Age International)
    isbn: null,
    candidates: ["9788122437607", "8122437605", "9788122436358", "8122436358"],
    why: "OL 'Engineering Mechanics' by S.S. Bhavikatti (New Age International) — exact title and author",
  },
  {
    id: "cmxamc99a00q5kz6w7cmt9286", // Engineering Thermodynamics — P.K. Nag (McGraw Hill, 5th)
    isbn: "9789339221168",
    candidates: ["0070965307", "9780070965300", "0070260621", "9780070260627", "9781259062568", "1259062562", "9780074602751", "0074602756"],
    why: "OL 'Engineering Thermodynamics' by P.K. Nag (McGraw) — exact title and author, other printings",
  },
  {
    id: "cmxamc99h00qpkz6wuhh16mtu", // Theory of Machines — S.S. Rattan (McGraw Hill)
    isbn: "9789332586371",
    candidates: ["9353166284", "9789353166281", "9780074603208", "0074603205"],
    why: "OL 'Theory of Machines' by Rattan (McGraw) — exact title and author, other printings",
  },
  {
    id: "cmxamc9cv00w1kz6wofke7prp", // Higher Engineering Mathematics — V. Ramana (McGraw-Hill)
    isbn: null,
    candidates: ["9780070634190", "007063419X"],
    why: "OL 'Higher Engineering Mathematics' by RAMANA (McGraw) — exact title and author",
  },
  {
    id: "cmxamc9dw00wvkz6wz06cx67b", // Higher Engineering Mathematics — H. K. Dass (S. Chand, 3rd)
    isbn: null,
    candidates: ["8121938902", "9788121938907"],
    why: "OL 'S Chand Higher Engineering Mathematics' by H K Dass — same work under the publisher-prefixed title",
  },
  {
    id: "cmxamc99v00rxkz6wgxj9euys", // Quantitative Aptitude — R.S. Aggarwal (S. Chand)
    isbn: "9789352533826",
    candidates: ["9352534026", "9789352534029", "9358705019", "9789358705010", "8121924987", "9788121924986"],
    why: "OL 'Quantitative Aptitude for Competitive Examinations' by R.S. Aggarwal (S. Chand) — exact title and author, other printings",
  },
  {
    id: "cmxamc98q00opkz6wnqqrcmh6", // Network Analysis and Synthesis — Franklin F. Kuo (Wiley, 2nd)
    isbn: "9788126515577",
    candidates: ["0471511161", "9780471511168"],
    why: "OL 'Network Analysis and Synthesis' by Franklin Fa-Kun Kuo (Wiley) — exact title and author, other printings",
  },
  {
    id: "cmxamc97400m1kz6wl6ly7q8u", // Computer Networking: A Top-Down Approach — Kurose & Ross (Pearson, 8th)
    isbn: "9789353065906",
    candidates: ["9781292405506", "9788131790540", "9780134311159", "9780136681557", "0136681557", "9780133594140", "0133594149"],
    why: "OL 'Computer networking' by James F. Kurose & Keith W. Ross (Pearson) — same work, other printings",
  },
  {
    id: "cmxamc98y00p9kz6wqhl1sl0r", // DSP — Proakis & Manolakis (Pearson, 4th)
    isbn: "9789332538417",
    candidates: ["9788120330306", "8120330307", "9780132287319", "9780131873742", "0131873741"],
    why: "OL 'Digital signal processing' by John G. Proakis & Dimitris K Manolakis — same work (short-title printing)",
  },
  {
    id: "cmxamc99e00qhkz6w2iqbq7fs", // Fundamentals of Heat and Mass Transfer — Bergman et al. (Wiley, 8th)
    isbn: "9788126556887",
    candidates: ["9781119353881", "1119353882", "9781118137253", "1118137256", "9780470501979", "0470501979"],
    why: "OL 'Fundamentals of heat and mass transfer' by Bergman / Lavine / Incropera (Wiley) — exact title, same authors, other printings",
  },
  {
    id: "cmxamc99100phkz6wyybi6ho1", // Microelectronic Circuits — Sedra & Smith (OUP, 8th)
    isbn: "9780190853464",
    candidates: ["0190853506", "9780190853549", "9780190617561", "019061756X", "9780198089131"],
    why: "OL 'Microelectronic circuits' by Adel S. Sedra & Kenneth C. Smith (OUP) — exact title and authors, other printings",
  },
  {
    id: "cmxamc9hg0107kz6wot7ue9h9", // A Textbook of Electrical Technology — Theraja (S. Chand)
    isbn: null,
    candidates: ["8121902894", "9788121902892", "8121902908", "9788121902908"],
    why: "OL 'A text-book of electrical technology (in S.I. units)' by B. L. Theraja & A.K. Theraja (S. Chand) — the same multivolume work under its fuller printing title",
  },
];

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

/* ---------- polite cover fetching ---------- */

let lastCoverRequest = 0;

async function pacedCoverFetch(url: string): Promise<{ status: number; location?: string; buf?: Buffer; type?: string }> {
  const gap = Date.now() - lastCoverRequest;
  if (gap < 8000) await sleep(8000 - gap);
  lastCoverRequest = Date.now();
  const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(25000) });
  if (res.status === 302 || res.status === 301) {
    const loc = res.headers.get("location") ?? undefined;
    return { status: res.status, location: loc };
  }
  if (res.status === 200) {
    const type = res.headers.get("content-type") ?? "";
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: 200, buf, type };
  }
  return { status: res.status };
}

async function tryCoverUrl(url: string): Promise<Buffer | null | "throttled" | "blocked-host"> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let out;
    try {
      out = await pacedCoverFetch(url);
    } catch (e) {
      console.log(`  … network error (${String(e).slice(0, 60)}), waiting 30s`);
      await sleep(30000);
      continue;
    }
    if (out.status === 200) {
      if (out.buf && out.type?.startsWith("image/") && out.buf.length >= 1000) return out.buf;
      return null; /* empty image = no cover registered */
    }
    if (out.status === 429 || out.status >= 500) {
      console.log(`  … ${out.status} from covers host, waiting 60s (attempt ${attempt + 1})`);
      await sleep(60000);
      continue;
    }
    if (out.status === 302 || out.status === 301) {
      if (out.location?.includes("archive.org")) {
        console.log(`  … cover hosted on archive.org (unreachable from this sandbox) — skipped`);
        return "blocked-host";
      }
      /* other redirect — follow manually once */
      try {
        const res2 = await fetch(out.location!, { redirect: "follow", signal: AbortSignal.timeout(25000) });
        if (res2.status === 200) {
          const type = res2.headers.get("content-type") ?? "";
          const buf = Buffer.from(await res2.arrayBuffer());
          if (type.startsWith("image/") && buf.length >= 1000) return buf;
        }
      } catch {
        /* fall through */
      }
      return null;
    }
    return null; /* 404 = no cover */
  }
  return "throttled";
}

/* ---------- metadata host (not throttled) ---------- */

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

/* ---------- persistence ---------- */

async function saveCover(
  bookId: string,
  filename: string,
  buf: Buffer,
  source: string,
  usedIsbn: string | null,
  label: string,
): Promise<void> {
  writeFileSync(`${COVERS_DIR}/${filename}.jpg`, buf);
  await db.book.update({
    where: { id: bookId },
    data: { coverImage: `/covers/${filename}.jpg`, coverSource: source, coverIsbn: usedIsbn },
  });
  console.log(`+ SAVED ${filename} (${label})  buf=${buf.length}B`);
}

/* ---------- per-book resolution ---------- */

type BookRow = { id: string; isbn: string | null; title: string; author: string };

async function resolveBook(b: BookRow, manualEntry?: Manual): Promise<void> {
  console.log(`\n== ${b.title} — ${b.author.slice(0, 40)}`);

  /* 1. metadata: cover_i + registered ISBNs from the same work */
  let doc: OlDoc | undefined;
  try {
    const docs = await searchOl(b.title, b.author);
    doc = docs.find((d) => isSameBook(d.title ?? "", d.author_name ?? [], b.title, b.author));
    await sleep(2500);
  } catch {
    /* metadata hiccup — manual candidates still apply */
  }

  /* candidate cover URLs, in order */
  type Cand = { url: string; filename: string; isbn: string | null; label: string };
  const cands: Cand[] = [];

  if (doc?.cover_i) {
    cands.push({
      url: `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg?default=false`,
      filename: b.isbn ?? `olid-${doc.cover_i}`,
      isbn: b.isbn,
      label: `OL cover_i ${doc.cover_i} (work match)`,
    });
  }

  const isbnOrder: { isbn: string; label: string }[] = [];
  if (manualEntry) {
    if (manualEntry.isbn) isbnOrder.push({ isbn: manualEntry.isbn, label: "own ISBN" });
    for (const c of manualEntry.candidates) isbnOrder.push({ isbn: c, label: "hand-verified same-work candidate" });
  }
  if (b.isbn && !isbnOrder.some((x) => x.isbn === b.isbn)) isbnOrder.unshift({ isbn: b.isbn, label: "own ISBN" });
  if (doc?.isbn) {
    for (const i of doc.isbn) {
      if (!isbnOrder.some((x) => x.isbn === i) && i.length >= 10) isbnOrder.push({ isbn: i, label: "work-match registered ISBN" });
    }
  }
  for (const x of isbnOrder) {
    cands.push({
      url: `https://covers.openlibrary.org/b/isbn/${x.isbn}-M.jpg?default=false`,
      filename: x.isbn,
      isbn: x.isbn,
      label: `OL ISBN ${x.isbn} (${x.label})`,
    });
  }

  const provenance = manualEntry
    ? `Open Library Covers API (manually verified work match — ${manualEntry.why})`
    : doc
      ? "Open Library Covers API (same work, matching printing)"
      : "Open Library Covers API (ISBN match)";

  let archiveSkips = 0;
  let throttles = 0;
  for (const c of cands.slice(0, 12)) {
    const r = await tryCoverUrl(c.url);
    if (r === "throttled") {
      throttles++;
      if (throttles >= 3) {
        console.log(`  … covers host still throttled — stopping this book`);
        break;
      }
      continue;
    }
    if (r === "blocked-host") {
      archiveSkips++;
      continue;
    }
    if (r) {
      await saveCover(b.id, c.filename, r, provenance, c.isbn, c.label);
      return;
    }
  }
  console.log(`= no reachable cover — placeholder kept (archive-unreachable: ${archiveSkips})`);
}

/* ---------- main ---------- */

const TIME_BUDGET_MS = 45 * 60 * 1000;
const started = Date.now();

async function main() {
  /* wait for the covers host to cool down before starting */
  console.log("probing covers host for cooldown…");
  for (let i = 0; i < 20; i++) {
    const r = await tryCoverUrl("https://covers.openlibrary.org/b/isbn/0070681821-M.jpg?default=false");
    if (r !== "throttled") break;
  }

  const books = await db.book.findMany({
    where: { catalogueHidden: false, OR: [{ coverImage: null }, { coverImage: "" }] },
    select: { id: true, isbn: true, title: true, author: true },
    orderBy: { title: "asc" },
  });
  console.log(`uncovered visible books: ${books.length}`);

  /* hand-verified entries first, then the rest */
  const queue: { book: BookRow; manualEntry?: Manual }[] = [];
  const byId = new Map(books.map((b) => [b.id, b]));
  for (const m of manual) {
    const book = byId.get(m.id);
    if (book) queue.push({ book, manualEntry: m });
  }
  for (const b of books) {
    if (!queue.some((q) => q.book.id === b.id)) queue.push({ book: b });
  }

  let covered = 0;
  for (const q of queue) {
    if (Date.now() - started > TIME_BUDGET_MS) {
      console.log(`\ntime budget reached — rerun the script to continue`);
      break;
    }
    await resolveBook(q.book, q.manualEntry);
    covered++;
  }
  console.log(`\ndone: processed ${covered} books this run`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
