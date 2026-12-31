export type SourceAccessType =
  | "FULL"
  | "PREVIEW"
  | "BORROW"
  | "INFO_ONLY"
  | "DISCOVERY";

export type SourceMatchConfidence =
  | "EXACT_ISBN"
  | "TITLE_AUTHOR_EDITION"
  | "DISCOVERY"
  | "RELATED_ALTERNATIVE";

export type MultiSourceEntry = {
  provider:
    | "CampusShelf Digital Library"
    | "Google Books"
    | "Open Library"
    | "OAPEN Library"
    | "OpenStax"
    | "LibreTexts"
    | "e-Adhyayan (INFLIBNET)"
    | "NDLI";
  accessType: SourceAccessType;
  matchConfidence: SourceMatchConfidence;
  url: string;
  embeddable: boolean;
  viewerKind: "CAMPUSSHELF_PDF" | "GOOGLE_BOOKS" | "EXTERNAL";
  license?: string | null;
  note: string;
  editionMatched?: string | null;
};

export type AlternativeOpenTextbook = {
  provider: "OpenStax" | "LibreTexts" | "OAPEN Library";
  title: string;
  authors: string;
  url: string;
  license: string;
  note: string;
};

type BookLookupInput = {
  id: string;
  title: string;
  author: string;
  isbn13: string | null;
  isbn10: string | null;
  edition: string | null;
  subjectName?: string | null;
};

const SOURCE_CACHE_TTL_MS = 30 * 60 * 1000;
const OPENSTAX_CATALOG_TTL_MS = 6 * 60 * 60 * 1000;

const multiSourceCache = new Map<
  string,
  {
    expiresAt: number;
    sources: MultiSourceEntry[];
    alternatives: AlternativeOpenTextbook[];
  }
>();

type OpenStaxCatalogBook = {
  id?: number;
  title?: string;
  slug?: string;
  webview_rex_link?: string;
  webview_link?: string;
  high_resolution_pdf_url?: string;
  low_resolution_pdf_url?: string;
  print_isbn_13?: string;
  digital_isbn_13?: string;
  print_isbn_10?: string;
  digital_isbn_10?: string;
  authors?: Array<{ name?: string }>;
  subjects?: Array<{ name?: string }>;
};

let openStaxCatalogCache: {
  expiresAt: number;
  books: OpenStaxCatalogBook[];
} | null = null;

function cleanIsbn(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = raw.replace(/[^0-9Xx]/g, "").toUpperCase();
  return clean.length === 10 || clean.length === 13 ? clean : null;
}

function normText(raw: string | null | undefined): string {
  return (raw ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "introduction",
  "principles",
  "fundamentals",
  "modern",
  "edition",
  "textbook",
  "volume",
  "part",
  "guide",
  "handbook",
]);

function significantTokens(raw: string): string[] {
  return normText(raw)
    .split(" ")
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

function titleMatches(a: string, b: string): boolean {
  const na = normText(a);
  const nb = normText(b);
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const ta = significantTokens(a);
  const tb = new Set(significantTokens(b));
  if (ta.length === 0 || tb.size === 0) return false;
  const overlap = ta.filter((t) => tb.has(t)).length;
  return overlap >= Math.min(2, ta.length) && overlap / Math.max(ta.length, tb.size) >= 0.5;
}

function authorMatches(bookAuthor: string, candidateAuthors: string): boolean {
  const tokensA = normText(bookAuthor)
    .split(" ")
    .filter((t) => t.length >= 3);
  const normB = normText(candidateAuthors);
  if (tokensA.length === 0 || !normB) return true; // do not reject if provider omitted authors
  return tokensA.some((t) => normB.includes(t));
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- 1. Open Library ---------------- */
type OpenLibraryBriefResponse = {
  records?: Record<
    string,
    {
      isbns?: string[];
      recordURL?: string;
      data?: {
        title?: string;
        authors?: Array<{ name?: string }>;
      };
      items?: Array<{
        status?: string;
        itemURL?: string;
        match?: string;
      }>;
    }
  >;
};

type OpenLibraryBooksApiResponse = Record<
  string,
  {
    title?: string;
    authors?: Array<{ name?: string }>;
    url?: string;
    preview?: string; // "full" | "borrow" | "restricted" | "noview"
    preview_url?: string;
  }
>;

async function lookupOpenLibrary(book: BookLookupInput): Promise<MultiSourceEntry | null> {
  const isbns = [book.isbn13, book.isbn10].filter((x): x is string => Boolean(x));
  for (const isbn of isbns) {
    const brief = await fetchJsonWithTimeout<OpenLibraryBriefResponse>(
      `https://openlibrary.org/api/volumes/brief/isbn/${encodeURIComponent(isbn)}.json`,
    );
    const firstRecord = brief?.records ? Object.values(brief.records)[0] : undefined;
    if (firstRecord) {
      const recTitle = firstRecord.data?.title ?? "";
      const recAuthors = (firstRecord.data?.authors ?? []).map((a) => a.name ?? "").join(" ");
      if (recTitle && (!titleMatches(book.title, recTitle) || !authorMatches(book.author, recAuthors))) {
        continue;
      }
      const items = firstRecord.items ?? [];
      const fullItem = items.find((it) => (it.status ?? "").toLowerCase() === "full access" && it.itemURL);
      if (fullItem?.itemURL) {
        return {
          provider: "Open Library",
          accessType: "FULL",
          matchConfidence: "EXACT_ISBN",
          url: fullItem.itemURL,
          embeddable: false,
          viewerKind: "EXTERNAL",
          license: "Public Domain / Open Access",
          note: "Full online text verified via Open Library / Internet Archive for this ISBN.",
          editionMatched: book.edition,
        };
      }
      const borrowItem = items.find((it) => {
        const st = (it.status ?? "").toLowerCase();
        return (st === "lendable" || st === "checked out" || st === "borrow") && it.itemURL;
      });
      if (borrowItem?.itemURL) {
        return {
          provider: "Open Library",
          accessType: "BORROW",
          matchConfidence: "EXACT_ISBN",
          url: borrowItem.itemURL,
          embeddable: false,
          viewerKind: "EXTERNAL",
          license: "Controlled Digital Lending (Open Library)",
          note: "Online borrowing available via Open Library (free Open Library account required to borrow).",
          editionMatched: book.edition,
        };
      }
      const restrictedItem = items.find((it) => (it.status ?? "").toLowerCase() === "restricted" && it.itemURL);
      if (restrictedItem?.itemURL) {
        return {
          provider: "Open Library",
          accessType: "PREVIEW",
          matchConfidence: "EXACT_ISBN",
          url: restrictedItem.itemURL,
          embeddable: false,
          viewerKind: "EXTERNAL",
          note: "Limited preview available on Open Library.",
          editionMatched: book.edition,
        };
      }
      if (firstRecord.recordURL) {
        return {
          provider: "Open Library",
          accessType: "INFO_ONLY",
          matchConfidence: "EXACT_ISBN",
          url: firstRecord.recordURL,
          embeddable: false,
          viewerKind: "EXTERNAL",
          note: "Bibliographic record found on Open Library; no online lending or full text is currently available.",
          editionMatched: book.edition,
        };
      }
    }

    // Fallback to Open Library Books API (bibkeys)
    const bibKey = `ISBN:${isbn}`;
    const booksApi = await fetchJsonWithTimeout<OpenLibraryBooksApiResponse>(
      `https://openlibrary.org/api/books?bibkeys=${encodeURIComponent(bibKey)}&format=json&jscmd=viewapi`,
    );
    const entry = booksApi?.[bibKey];
    if (entry) {
      const p = (entry.preview ?? "").toLowerCase();
      if (p === "full" && entry.preview_url) {
        return {
          provider: "Open Library",
          accessType: "FULL",
          matchConfidence: "EXACT_ISBN",
          url: entry.preview_url,
          embeddable: false,
          viewerKind: "EXTERNAL",
          license: "Public Domain / Open Access",
          note: "Full online reading available via Open Library.",
        };
      }
      if (p === "borrow" && entry.preview_url) {
        return {
          provider: "Open Library",
          accessType: "BORROW",
          matchConfidence: "EXACT_ISBN",
          url: entry.preview_url,
          embeddable: false,
          viewerKind: "EXTERNAL",
          license: "Controlled Digital Lending",
          note: "Online borrowing available via Open Library.",
        };
      }
      if (p === "restricted" && entry.preview_url) {
        return {
          provider: "Open Library",
          accessType: "PREVIEW",
          matchConfidence: "EXACT_ISBN",
          url: entry.preview_url,
          embeddable: false,
          viewerKind: "EXTERNAL",
          note: "Limited preview available via Open Library.",
        };
      }
      if (entry.url) {
        return {
          provider: "Open Library",
          accessType: "INFO_ONLY",
          matchConfidence: "EXACT_ISBN",
          url: entry.url,
          embeddable: false,
          viewerKind: "EXTERNAL",
          note: "Open Library catalogue entry only (no readable preview).",
        };
      }
    }
  }
  return null;
}

/* ---------------- 2. OAPEN Library ---------------- */
type OapenItem = {
  handle?: string;
  name?: string;
  metadata?: Array<{ key?: string; value?: string }>;
  bitstreams?: Array<{
    name?: string;
    mimeType?: string;
    retrieveLink?: string;
  }>;
};

async function lookupOapen(book: BookLookupInput): Promise<MultiSourceEntry | null> {
  const isbns = [book.isbn13, book.isbn10].filter((x): x is string => Boolean(x));
  for (const isbn of isbns) {
    const items = await fetchJsonWithTimeout<OapenItem[]>(
      `https://library.oapen.org/rest/search?query=dc.identifier.isbn:${encodeURIComponent(isbn)}&expand=metadata,bitstreams`,
    );
    if (!Array.isArray(items) || items.length === 0) continue;
    for (const item of items) {
      const meta = item.metadata ?? [];
      const title =
        meta.find((m) => m.key === "dc.title")?.value ?? item.name ?? "";
      const authors = meta
        .filter((m) => m.key === "dc.contributor.author")
        .map((m) => m.value ?? "")
        .join(" ");
      const itemIsbns = meta
        .filter((m) => m.key === "dc.identifier.isbn")
        .map((m) => cleanIsbn(m.value))
        .filter((x): x is string => Boolean(x));

      if (!itemIsbns.includes(isbn)) continue;
      if (title && !titleMatches(book.title, title)) continue;
      if (authors && !authorMatches(book.author, authors)) continue;

      const pdfBitstream = (item.bitstreams ?? []).find(
        (b) =>
          (b.mimeType === "application/pdf" || b.name?.toLowerCase().endsWith(".pdf")) &&
          b.retrieveLink,
      );
      const license =
        meta.find((m) => m.key === "dc.rights")?.value ??
        meta.find((m) => m.key === "dc.rights.uri")?.value ??
        "Open Access (OAPEN)";
      const pdfUrl = pdfBitstream?.retrieveLink
        ? `https://library.oapen.org${pdfBitstream.retrieveLink.startsWith("/") ? "" : "/"}${pdfBitstream.retrieveLink}`
        : null;
      const handleUrl = item.handle ? `https://library.oapen.org/handle/${item.handle}` : null;
      const targetUrl = pdfUrl ?? handleUrl;
      if (!targetUrl) continue;

      return {
        provider: "OAPEN Library",
        accessType: "FULL",
        matchConfidence: "EXACT_ISBN",
        url: targetUrl,
        embeddable: Boolean(pdfUrl),
        viewerKind: pdfUrl ? "CAMPUSSHELF_PDF" : "EXTERNAL",
        license,
        note: "Open-access peer-reviewed academic book verified on OAPEN Library.",
        editionMatched: book.edition,
      };
    }
  }
  return null;
}

/* ---------------- 3. OpenStax ---------------- */
async function getOpenStaxCatalog(): Promise<OpenStaxCatalogBook[]> {
  if (openStaxCatalogCache && openStaxCatalogCache.expiresAt > Date.now()) {
    return openStaxCatalogCache.books;
  }
  const data = await fetchJsonWithTimeout<{ books?: OpenStaxCatalogBook[] } | OpenStaxCatalogBook[]>(
    "https://openstax.org/apps/cms/api/books?format=json",
    5000,
  );
  const list = Array.isArray(data) ? data : data?.books ?? [];
  if (list.length > 0) {
    openStaxCatalogCache = {
      expiresAt: Date.now() + OPENSTAX_CATALOG_TTL_MS,
      books: list,
    };
  }
  return list;
}

async function lookupOpenStax(book: BookLookupInput): Promise<{
  exact: MultiSourceEntry | null;
  alternatives: AlternativeOpenTextbook[];
}> {
  const catalog = await getOpenStaxCatalog();
  if (catalog.length === 0) return { exact: null, alternatives: [] };

  const targetIsbns = [book.isbn13, book.isbn10].filter((x): x is string => Boolean(x));
  let exact: MultiSourceEntry | null = null;
  const alternatives: AlternativeOpenTextbook[] = [];
  const bookTokens = new Set(significantTokens(`${book.title} ${book.subjectName ?? ""}`));

  for (const item of catalog) {
    const itemIsbns = [
      cleanIsbn(item.print_isbn_13),
      cleanIsbn(item.digital_isbn_13),
      cleanIsbn(item.print_isbn_10),
      cleanIsbn(item.digital_isbn_10),
    ].filter((x): x is string => Boolean(x));

    const itemAuthors = (item.authors ?? []).map((a) => a.name ?? "").join(", ");
    const readUrl =
      item.webview_rex_link ||
      item.webview_link ||
      (item.slug ? `https://openstax.org/details/books/${item.slug}` : null);
    if (!readUrl || !item.title) continue;

    const isExactIsbn = targetIsbns.some((i) => itemIsbns.includes(i));
    const isExactTitleAuthor =
      titleMatches(book.title, item.title) && authorMatches(book.author, itemAuthors);

    if (!exact && (isExactIsbn || isExactTitleAuthor)) {
      exact = {
        provider: "OpenStax",
        accessType: "FULL",
        matchConfidence: isExactIsbn ? "EXACT_ISBN" : "TITLE_AUTHOR_EDITION",
        url: item.high_resolution_pdf_url || item.low_resolution_pdf_url || readUrl,
        embeddable: Boolean(item.high_resolution_pdf_url || item.low_resolution_pdf_url),
        viewerKind:
          item.high_resolution_pdf_url || item.low_resolution_pdf_url
            ? "CAMPUSSHELF_PDF"
            : "EXTERNAL",
        license: "CC BY 4.0 (OpenStax)",
        note: "Openly licensed full textbook from OpenStax (Rice University).",
      };
      continue;
    }

    // Related alternative open textbook matching subject/title keywords
    if (alternatives.length < 2 && bookTokens.size > 0) {
      const candidateTokens = significantTokens(
        `${item.title} ${(item.subjects ?? []).map((s) => s.name ?? "").join(" ")}`,
      );
      const overlap = candidateTokens.filter((t) => bookTokens.has(t)).length;
      if (overlap >= 2 || (overlap >= 1 && normText(item.title).split(" ").length <= 3 && bookTokens.has(normText(item.title)))) {
        alternatives.push({
          provider: "OpenStax",
          title: item.title,
          authors: itemAuthors || "OpenStax Contributors",
          url: readUrl,
          license: "CC BY 4.0",
          note: "Alternative openly licensed OpenStax textbook on a related topic (not the original edition).",
        });
      }
    }
  }

  return { exact, alternatives };
}

/* ---------------- 4. LibreTexts ---------------- */
type LibreTextsCatalogResponse = {
  books?: Array<{
    bookID?: string;
    title?: string;
    author?: string;
    subject?: string;
    isbn?: string;
    license?: string;
    links?: {
      online?: string;
      pdf?: string;
    };
  }>;
};

async function lookupLibreTexts(book: BookLookupInput): Promise<{
  exact: MultiSourceEntry | null;
  alternatives: AlternativeOpenTextbook[];
}> {
  const keywords = significantTokens(book.title).slice(0, 4).join(" ");
  if (!keywords) return { exact: null, alternatives: [] };

  const data = await fetchJsonWithTimeout<LibreTextsCatalogResponse>(
    `https://commons.libretexts.org/api/v1/commons/catalog?search=${encodeURIComponent(keywords)}`,
  );
  const items = data?.books ?? [];
  if (!Array.isArray(items) || items.length === 0) {
    return { exact: null, alternatives: [] };
  }

  let exact: MultiSourceEntry | null = null;
  const alternatives: AlternativeOpenTextbook[] = [];
  const targetIsbns = [book.isbn13, book.isbn10].filter((x): x is string => Boolean(x));
  const bookTokens = new Set(significantTokens(`${book.title} ${book.subjectName ?? ""}`));

  for (const item of items) {
    const readUrl = item.links?.online || item.links?.pdf;
    if (!readUrl || !item.title) continue;
    const itemIsbn = cleanIsbn(item.isbn);
    const isExactIsbn = Boolean(itemIsbn && targetIsbns.includes(itemIsbn));
    const isExactTitleAuthor =
      titleMatches(book.title, item.title) && authorMatches(book.author, item.author ?? "");

    if (!exact && (isExactIsbn || isExactTitleAuthor)) {
      exact = {
        provider: "LibreTexts",
        accessType: "FULL",
        matchConfidence: isExactIsbn ? "EXACT_ISBN" : "TITLE_AUTHOR_EDITION",
        url: readUrl,
        embeddable: Boolean(item.links?.pdf),
        viewerKind: item.links?.pdf ? "CAMPUSSHELF_PDF" : "EXTERNAL",
        license: item.license || "Open Educational Resource (LibreTexts)",
        note: "Openly licensed textbook matched on LibreTexts Commons.",
      };
      continue;
    }

    if (alternatives.length < 2 && bookTokens.size > 0) {
      const candTokens = significantTokens(`${item.title} ${item.subject ?? ""}`);
      const overlap = candTokens.filter((t) => bookTokens.has(t)).length;
      if (overlap >= 1) {
        alternatives.push({
          provider: "LibreTexts",
          title: item.title,
          authors: item.author || "LibreTexts Contributors",
          url: readUrl,
          license: item.license || "CC BY / OER",
          note: "Alternative openly licensed LibreTexts textbook on a related topic (not the original edition).",
        });
      }
    }
  }

  return { exact, alternatives };
}

/* ---------------- 5 & 6. e-Adhyayan (INFLIBNET) & NDLI Discovery ---------------- */
function buildAcademicDiscoveryEntries(book: BookLookupInput): MultiSourceEntry[] {
  const query = [book.title, book.isbn13 || book.isbn10].filter(Boolean).join(" ");
  return [
    {
      provider: "NDLI",
      accessType: "DISCOVERY",
      matchConfidence: "DISCOVERY",
      url: `https://ndl.iitkgp.ac.in/se?q=${encodeURIComponent(query)}`,
      embeddable: false,
      viewerKind: "EXTERNAL",
      license: "Provider-dependent (NDLI)",
      note: "Search National Digital Library of India (NDLI). Full-text access depends on publisher rights and NDLI sign-in.",
    },
    {
      provider: "e-Adhyayan (INFLIBNET)",
      accessType: "DISCOVERY",
      matchConfidence: "DISCOVERY",
      url: "https://ebooks.inflibnet.ac.in/",
      embeddable: false,
      viewerKind: "EXTERNAL",
      license: "INFLIBNET / UGC Open & Institutional",
      note: "Search e-Adhyayan (INFLIBNET) for Indian undergraduate and postgraduate e-books.",
    },
  ];
}

/* ---------------- Aggregator ---------------- */
export async function lookupMultiSourceBookAccess(book: BookLookupInput): Promise<{
  sources: MultiSourceEntry[];
  alternatives: AlternativeOpenTextbook[];
}> {
  const cached = multiSourceCache.get(book.id);
  if (cached && cached.expiresAt > Date.now()) {
    return { sources: cached.sources, alternatives: cached.alternatives };
  }

  const [openLib, oapen, openStax, libreTexts] = await Promise.all([
    lookupOpenLibrary(book),
    lookupOapen(book),
    lookupOpenStax(book),
    lookupLibreTexts(book),
  ]);

  const sources: MultiSourceEntry[] = [];
  if (oapen) sources.push(oapen);
  if (openStax.exact) sources.push(openStax.exact);
  if (libreTexts.exact) sources.push(libreTexts.exact);
  if (openLib) sources.push(openLib);
  sources.push(...buildAcademicDiscoveryEntries(book));

  const alternatives: AlternativeOpenTextbook[] = [
    ...openStax.alternatives,
    ...libreTexts.alternatives,
  ].slice(0, 3);

  multiSourceCache.set(book.id, {
    expiresAt: Date.now() + SOURCE_CACHE_TTL_MS,
    sources,
    alternatives,
  });

  return { sources, alternatives };
}
