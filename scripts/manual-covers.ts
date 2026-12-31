/**
 * Manual-verified cover fetches — round 2 for priority catalogue books whose
 * covers the automated matcher missed (author-name spelling variants and
 * title variants that Open Library indexes differently).
 *
 * Every entry below was verified by hand against Open Library's search
 * results on the run date:
 *   - the OL work title matches the catalogue title exactly or is the same
 *     work under its fuller/alternate printing title, AND
 *   - the OL author list is the same author (including documented spelling
 *     variants such as Balagurusamy / Balaguruswamy), AND
 *   - the cover is fetched only for ISBNs registered on Open Library for
 *     that work (the catalogue book's own ISBN is always tried first).
 *
 * Books whose candidates all lack covers keep the CampusShelf placeholder.
 *
 * Run: bun scripts/manual-covers.ts
 */
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "node:fs";

const db = new PrismaClient();
const COVERS_DIR = "public/covers";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let consecutive429 = 0;

async function fetchOlCover(isbn: string): Promise<boolean> {
  /* Open Library throttles per IP; back off politely on 429 instead of
     skipping the candidate — the cover may genuinely exist. */
  const delays = [15000, 30000, 60000, 90000];
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    const res = await fetch(
      `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`,
      { redirect: "follow", signal: AbortSignal.timeout(25000) },
    );
    if (res.status === 200) {
      const type = res.headers.get("content-type") ?? "";
      const buf = Buffer.from(await res.arrayBuffer());
      if (!type.startsWith("image/") || buf.length < 1000) return false; /* 404-style empty */
      consecutive429 = 0;
      writeFileSync(`${COVERS_DIR}/${isbn}.jpg`, buf);
      return true;
    }
    if (res.status === 429 || res.status >= 500) {
      if (attempt === delays.length) return false; /* gave up — retry next run */
      const wait = delays[attempt]!;
      console.log(`  … ${res.status} from Open Library, waiting ${wait / 1000}s (attempt ${attempt + 1})`);
      await sleep(wait);
      continue;
    }
    return false; /* 404 = no cover registered for this ISBN */
  }
  return false;
}

type Entry = {
  id: string; // catalogue book id
  isbn: string | null; // the book's own ISBN (tried first)
  candidates: string[]; // ISBNs registered on OL for the same work (hand-verified)
  why: string; // human verification note
};

const entries: Entry[] = [
  {
    id: "cmxamc9f300y7kz6w8p1n06pg", // Programming in ANSI C — E. Balaguruswamy (Tata McGraw-Hill, 7th)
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
    id: "cmxamc9gw00zjkz6wnmkw08ty", // Engineering Mechanics — S. S. Bhavikatti (New Age International)
    isbn: null,
    candidates: ["9788122437607", "8122437605", "9788122436358", "8122436358"],
    why: "OL 'Engineering Mechanics' by S.S. Bhavikatti (New Age International) — exact title and author",
  },
  /* REMOVED: Strength of Materials — R.K. Bansal (Laxmi).
     Open Library holds only a back-cover scan (barcode side, 9788170082026 /
     cover id 5250629) for this entire work — fetched once and deliberately
     reverted to the CampusShelf placeholder: a blank-looking back scan is
     worse than our honest placeholder. Do not re-add this ISBN. */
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
    id: "cmxamc99v00rxkz6wgxj9euys", // Quantitative Aptitude for Competitive Examinations — R.S. Aggarwal (S. Chand)
    isbn: "9789352533826",
    candidates: ["9352534026", "9789352534029", "9358705019", "9789358705010", "8121924987", "9788121924986"],
    why: "OL 'Quantitative Aptitude for Competitive Examinations' by R.S. Aggarwal (S. Chand) — exact title and author, other printings",
  },
  {
    id: "cmxamc99600pvkz6wpkxr8y9i", // Electrical Machinery — Fitzgerald, Kingsley, Umans (McGraw Hill, 7th)
    isbn: "9789332570332",
    candidates: ["0073660094", "9780073660097", "0071129464", "9780070211407"],
    why: "OL 'Electric machinery' by A. E. Fitzgerald / Kingsley / Umans (McGraw) — the same classic work, McGraw printing",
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
    id: "cmxamc98y00p9kz6wqhl1sl0r", // DSP: Principles, Algorithms and Applications — Proakis & Manolakis (Pearson, 4th)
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
    id: "cmxamc99100phkz6wyybi6ho1", // Microelectronic Circuits — Sedra, Smith (OUP, 8th)
    isbn: "9780190853464",
    candidates: ["0190853506", "9780190853549", "9780190617561", "019061756X", "9780198089131"],
    why: "OL 'Microelectronic circuits' by Adel S. Sedra & Kenneth C. Smith (OUP) — exact title and authors, other printings",
  },
  {
    id: "cmxamc9hg0107kz6wot7ue9h9", // A Textbook of Electrical Technology — Theraja (S. Chand reprint 2014)
    isbn: null,
    candidates: ["8121902894", "9788121902892", "8121902908", "9788121902908"],
    why: "OL 'A text-book of electrical technology (in S.I. units)' by B. L. Theraja & A.K. Theraja (S. Chand) — the same multivolume work under its fuller printing title",
  },
];

let fetched = 0;
for (const e of entries) {
  const book = await db.book.findUnique({ where: { id: e.id }, select: { title: true, author: true, coverImage: true } });
  if (!book) {
    console.error(`MISSING book ${e.id}`);
    continue;
  }
  if (book.coverImage) {
    console.log(`skip (already covered): ${book.title}`);
    continue;
  }
  const order = [...(e.isbn ? [e.isbn] : []), ...e.candidates];
  let used: string | null = null;
  for (const isbn of order) {
    await sleep(2200); /* gentle pacing — stay well under OL's per-IP limit */
    try {
      if (await fetchOlCover(isbn)) {
        used = isbn;
        break;
      }
    } catch {
      /* network hiccup — try next candidate */
    }
  }
  if (used) {
    await db.book.update({
      where: { id: e.id },
      data: {
        coverImage: `/covers/${used}.jpg`,
        coverSource: `Open Library Covers API (manually verified work match — ${e.why})`,
        coverIsbn: used,
      },
    });
    fetched++;
    console.log(`+ ${used}  ${book.title.slice(0, 55)} — ${book.author.slice(0, 30)}`);
  } else {
    console.log(`? no cover available for any candidate — placeholder kept: ${book.title.slice(0, 55)}`);
  }
}
console.log(`done: ${fetched} covers fetched`);
await db.$disconnect();
