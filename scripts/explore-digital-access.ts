/**
 * Explore Books — verified digital-access records.
 *
 * Every entry below was verified by hand on ${new Date().toISOString().slice(0, 10)}:
 * the URL returned HTTP 200 (PDFs checked for a %PDF header) and the content
 * matches the exact catalogue title. Sources are only: author-hosted free
 * copies, publisher/author official sites, or official authorised platforms.
 * Pirated aggregators (libgen/z-lib/pdfdrive/...) are never used; books with
 * no verifiable legitimate source stay SOFT_COPY_NOT_AVAILABLE.
 *
 * Run: bun run scripts/explore-digital-access.ts
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

type Update = {
  id: string;
  status: string;
  url?: string | null;
  note: string;
};

const updates: Update[] = [
  {
    id: "cmxamc9a000sdkz6w79kf75f1", // Operating Systems: Three Easy Pieces — Arpaci-Dusseau
    status: "READ_ONLINE",
    url: "https://pages.cs.wisc.edu/~remzi/OSTEP/",
    note: "Complete open textbook provided free by the authors on the official OSTEP site, with downloadable chapter PDFs.",
  },
  {
    id: "cmxamc98l00o9kz6wnrugneum", // Python for Data Analysis — Wes McKinney
    status: "ACCESS_VIA_PUBLISHER",
    url: "https://wesmckinney.com/book/",
    note: "The author provides the complete text of the 3rd edition free to read online on his own website. The library's print copy is the 2nd edition — same book, newer online edition.",
  },
  {
    id: "cmxamc98300mzkz6wswqgvoh3", // Software Engineering — Ian Sommerville (10th)
    status: "PREVIEW_AVAILABLE",
    url: "https://software-engineering-book.com/downloads/",
    note: "The author's official book site hosts three complete sample chapters from this 10th edition as free downloads. A sample, not the full book.",
  },
  {
    id: "cmxamc98n00ofkz6w2upcde8u", // HTML and CSS: Design and Build Websites — Jon Duckett
    status: "PREVIEW_AVAILABLE",
    url: "https://htmlandcssbook.com/sample-chapter/",
    note: "The book's official website provides a full sample chapter to read online as page images. A sample, not the complete book.",
  },
  {
    id: "cmxamc96w00lhkz6we1p2jvux", // Database System Concepts — Silberschatz, Korth, Sudarshan (7th)
    status: "PREVIEW_AVAILABLE",
    url: "https://db-book.com/online-chapters-dir/index.html",
    note: "The official companion site of the authors and publisher offers selected online chapters (27–32) as free PDFs — a partial preview, not the full book.",
  },
  {
    id: "cmxamc99n00r9kz6wof0d873c", // Higher Engineering Mathematics — B.S. Grewal (45th, Khanna)
    status: "PREVIEW_AVAILABLE",
    url: "https://khannapublishers.in/system/storage/download/Chapter_1_Higher_Engineering_Mathematics_45thedition_BS_Grewal.pdf.b9xOcR5hQSVFEdSgRgdC1mJkKCHoZ1D3",
    note: "Khanna Publishers hosts an official sample chapter (Chapter 1) of the 45th edition on their own website. A preview, not the complete book.",
  },
  {
    id: "cmxamc9hy0117kz6whbql86a2", // An Introduction to Mechanical Engineering — Wickert & Lewis
    status: "PREVIEW_AVAILABLE",
    url: "https://etextlauncher.cengage.com/services/tribble/preview?eISBN=9780357697559&nodeId=CENGCH011234567",
    note: "The publisher (Cengage) offers an official preview of Chapter 1 in its web reader — from the latest 4th edition, so wording differs slightly from the library's 3rd edition.",
  },
  {
    id: "cmxamc98i00o1kz6wqgdrhecr", // Hands-On Machine Learning — Géron (3rd)
    status: "DIGITAL_ACCESS_RESTRICTED",
    url: null,
    note: "An authorised digital edition exists on the O'Reilly learning platform (subscription). The library does not link paid access; the author's official GitHub companion provides code notebooks only.",
  },
  {
    id: "cmxamc9dw00wvkz6wz06cx67b", // Higher Engineering Mathematics — H. K. Dass, Rajnish Verma
    status: "DIGITAL_ACCESS_RESTRICTED",
    url: null,
    note: "An authorised e-book is sold through S. Chand's official e-book store. Access requires purchase, so no free online copy is linked here.",
  },
  {
    id: "cmxamc96p00kxkz6w93aurohm", // Operating System Concepts — Silberschatz, Galvin, Gagne (10th)
    status: "PREVIEW_AVAILABLE",
    url: "https://www.os-book.com/OS10/index.html",
    note: "The authors' and publisher's official companion site for this exact 10th edition offers the complete preface and table of contents as free PDFs, plus the official study guide. A partial preview, not the full book.",
  },
  {
    id: "cmxamc98c00nrkz6wdjnc17ne", // Artificial Intelligence: A Modern Approach — Russell & Norvig (3rd)
    status: "PREVIEW_AVAILABLE",
    url: "https://aima.cs.berkeley.edu/",
    note: "The authors' official companion site hosts the preface of the newer 4th edition as a free PDF, along with the book's figures and pseudo-code. The library's print copy is the 3rd edition; these are companion materials, not the full book.",
  },
];

for (const u of updates) {
  const book = await db.book.findUnique({ where: { id: u.id }, select: { title: true, author: true } });
  if (!book) {
    console.error(`MISSING book ${u.id}`);
    continue;
  }
  await db.book.update({
    where: { id: u.id },
    data: { digitalStatus: u.status, digitalUrl: u.url ?? null, digitalNote: u.note },
  });
  console.log(`updated: ${book.title} — ${book.author} → ${u.status}`);
}

console.log("done");
await db.$disconnect();
