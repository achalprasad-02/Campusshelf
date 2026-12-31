import { db } from "@/lib/db"
import { HttpError, requireRole } from "../auth"
import { audit, ok, parseBody } from "../helpers"

type Q = URLSearchParams

export type DuplicateStatus =
  | "EXACT_DUPLICATE"
  | "DIFFERENT_EDITION"
  | "POSSIBLE_DUPLICATE"
  | "NEW_RECORD"

export type PreviewStatus =
  | "FULL_PREVIEW"
  | "LIMITED_PREVIEW"
  | "INFO_ONLY"
  | "NO_PREVIEW"

export type ExistingMatchSummary = {
  id: string
  title: string
  author: string
  isbn: string | null
  isbn10: string | null
  publisher: string
  edition: string | null
  publishedYear: string | null
  googleVolumeId: string | null
  availableCopies: number
  totalCopies: number
}

export type GoogleBookCandidate = {
  googleVolumeId: string
  title: string
  authors: string
  publisher: string
  publishedDate: string | null
  publishedYear: string | null
  edition: string | null
  isbn13: string | null
  isbn10: string | null
  description: string
  coverImage: string | null
  previewStatus: PreviewStatus
  infoLink: string | null
  previewLink: string | null
  missingFields: string[]
  duplicateStatus: DuplicateStatus
  duplicateReason: string | null
  existingMatch: ExistingMatchSummary | null
}

function normalizeStr(s: string | null | undefined): string {
  return (s ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function normalizeIsbn(s: string | null | undefined): string | null {
  if (!s) return null
  const clean = s.replace(/[^0-9Xx]/g, "").toUpperCase()
  return clean.length === 10 || clean.length === 13 ? clean : null
}

function extractYear(raw: string | null | undefined): string | null {
  if (!raw) return null
  const m = raw.match(/\b(19|20)\d{2}\b/)
  return m ? m[0] : null
}

function computePreviewStatus(
  viewability?: string,
  previewLink?: string | null,
  infoLink?: string | null,
): PreviewStatus {
  const v = (viewability ?? "").toUpperCase()
  if (v === "ALL_PAGES") return "FULL_PREVIEW"
  if (v === "PARTIAL") return "LIMITED_PREVIEW"
  if (previewLink) return "LIMITED_PREVIEW"
  if (infoLink) return "INFO_ONLY"
  return "NO_PREVIEW"
}

function missingFieldsOf(item: {
  isbn13?: string | null
  isbn10?: string | null
  publisher?: string | null
  description?: string | null
  coverImage?: string | null
  publishedYear?: string | null
}): string[] {
  const missing: string[] = []
  if (!item.isbn13 && !item.isbn10) missing.push("ISBN")
  if (!item.publisher || item.publisher === "Unknown Publisher") missing.push("Publisher")
  if (!item.publishedYear) missing.push("Publication Year")
  if (!item.description) missing.push("Description")
  if (!item.coverImage) missing.push("Cover Image")
  return missing
}

type ExistingBookRow = {
  id: string
  title: string
  author: string
  isbn: string | null
  isbn10: string | null
  publisher: string
  edition: string | null
  publishedYear: string | null
  googleVolumeId: string | null
  copies: { status: string }[]
}

function toExistingSummary(b: ExistingBookRow): ExistingMatchSummary {
  return {
    id: b.id,
    title: b.title,
    author: b.author,
    isbn: b.isbn,
    isbn10: b.isbn10,
    publisher: b.publisher,
    edition: b.edition,
    publishedYear: b.publishedYear,
    googleVolumeId: b.googleVolumeId,
    availableCopies: b.copies.filter((c) => c.status === "AVAILABLE").length,
    totalCopies: b.copies.length,
  }
}

export function classifyDuplicate(
  candidate: {
    googleVolumeId?: string | null
    title: string
    authors: string
    isbn13?: string | null
    isbn10?: string | null
    publisher?: string | null
    publishedYear?: string | null
  },
  existingBooks: ExistingBookRow[],
): {
  status: DuplicateStatus
  reason: string | null
  existingMatch: ExistingMatchSummary | null
} {
  const candVolId = candidate.googleVolumeId?.trim() || null
  const candIsbn13 = normalizeIsbn(candidate.isbn13)
  const candIsbn10 = normalizeIsbn(candidate.isbn10)
  const candTitle = normalizeStr(candidate.title)
  const candAuthor = normalizeStr(candidate.authors)
  const candPub = normalizeStr(candidate.publisher)
  const candYear = extractYear(candidate.publishedYear)

  // 1. Exact Google Volume ID match
  if (candVolId) {
    const m = existingBooks.find((b) => b.googleVolumeId === candVolId)
    if (m) {
      return {
        status: "EXACT_DUPLICATE",
        reason: `Matches existing Google Volume ID (${candVolId}).`,
        existingMatch: toExistingSummary(m),
      }
    }
  }

  // 2. Exact ISBN-13 or ISBN-10 match
  if (candIsbn13 || candIsbn10) {
    const m = existingBooks.find((b) => {
      const b13 = normalizeIsbn(b.isbn)
      const b10 = normalizeIsbn(b.isbn10)
      return (
        (candIsbn13 && (b13 === candIsbn13 || b10 === candIsbn13)) ||
        (candIsbn10 && (b13 === candIsbn10 || b10 === candIsbn10))
      )
    })
    if (m) {
      return {
        status: "EXACT_DUPLICATE",
        reason: `Matches existing ISBN (${candIsbn13 || candIsbn10}).`,
        existingMatch: toExistingSummary(m),
      }
    }
  }

  // 3. Normalized title + author comparison (distinguish same edition vs different edition vs possible duplicate)
  if (candTitle) {
    const authorTokens = candAuthor.split(" ").filter((t) => t.length >= 3)
    const titleMatches = existingBooks.filter((b) => normalizeStr(b.title) === candTitle)

    for (const m of titleMatches) {
      const mAuthor = normalizeStr(m.author)
      const authorOverlap =
        !candAuthor ||
        !mAuthor ||
        mAuthor === candAuthor ||
        (authorTokens.length > 0 && authorTokens.some((t) => mAuthor.includes(t)))

      if (!authorOverlap) continue

      const mIsbn13 = normalizeIsbn(m.isbn)
      const mIsbn10 = normalizeIsbn(m.isbn10)
      const mPub = normalizeStr(m.publisher)
      const mYear = extractYear(m.publishedYear)

      // Different ISBN -> definitely a different edition of the same title/author
      if ((candIsbn13 && mIsbn13 && candIsbn13 !== mIsbn13) || (candIsbn10 && mIsbn10 && candIsbn10 !== mIsbn10)) {
        return {
          status: "DIFFERENT_EDITION",
          reason: `Same title and author, different ISBN (${candIsbn13 || candIsbn10} vs ${mIsbn13 || mIsbn10}).`,
          existingMatch: toExistingSummary(m),
        }
      }

      // Same publisher + same year (when both present) -> exact duplicate
      if (candPub && mPub && candPub === mPub && candYear && mYear && candYear === mYear) {
        return {
          status: "EXACT_DUPLICATE",
          reason: "Same title, author, publisher, and publication year.",
          existingMatch: toExistingSummary(m),
        }
      }

      // Different publisher or different publication year -> different edition
      if ((candYear && mYear && candYear !== mYear) || (candPub && mPub && candPub !== mPub)) {
        return {
          status: "DIFFERENT_EDITION",
          reason: "Same title and author, different publisher or publication year.",
          existingMatch: toExistingSummary(m),
        }
      }

      // Title + author match but missing distinguishing ISBN/year/publisher -> possible duplicate
      return {
        status: "POSSIBLE_DUPLICATE",
        reason: "Same normalized title and author; verify edition details before importing.",
        existingMatch: toExistingSummary(m),
      }
    }

    // 4. Strong partial title + same author -> possible duplicate
    if (candTitle.length >= 8 && authorTokens.length > 0) {
      const partial = existingBooks.find((b) => {
        const bt = normalizeStr(b.title)
        const ba = normalizeStr(b.author)
        const titleSimilar = bt.includes(candTitle) || candTitle.includes(bt)
        const authSimilar = authorTokens.every((t) => ba.includes(t))
        return titleSimilar && authSimilar
      })
      if (partial) {
        return {
          status: "POSSIBLE_DUPLICATE",
          reason: "Similar title by the same author found in catalogue.",
          existingMatch: toExistingSummary(partial),
        }
      }
    }
  }

  return { status: "NEW_RECORD", reason: null, existingMatch: null }
}

type GoogleVolume = {
  id: string
  volumeInfo?: {
    title?: string
    subtitle?: string
    authors?: string[]
    publisher?: string
    publishedDate?: string
    description?: string
    industryIdentifiers?: { type?: string; identifier?: string }[]
    imageLinks?: { thumbnail?: string; smallThumbnail?: string }
    infoLink?: string
    previewLink?: string
    contentVersion?: string
  }
  accessInfo?: {
    viewability?: string
  }
}

function buildGoogleQuery(q: string, mode: string): string {
  const clean = q.trim()
  switch (mode) {
    case "title":
      return `intitle:${clean}`
    case "author":
      return `inauthor:${clean}`
    case "isbn":
      return `isbn:${clean.replace(/[^0-9Xx]/g, "")}`
    case "subject":
      return `subject:${clean}`
    default:
      return clean
  }
}

// Short-lived in-memory cache (5 min) to avoid redundant Google Books API calls
const gbSearchCache = new Map<string, { ts: number; totalItems: number; items: GoogleVolume[] }>()

export async function searchGoogleBooks(q: Q) {
  await requireRole("LIBRARIAN", "ADMIN")
  const rawQuery = (q.get("q") || "").trim()
  if (rawQuery.length < 2) {
    throw new HttpError(422, "Enter at least 2 characters to search Google Books.")
  }
  const mode = q.get("mode") || "keywords"
  const startIndex = Math.max(0, parseInt(q.get("startIndex") || "0", 10) || 0)
  const maxResults = Math.min(40, Math.max(1, parseInt(q.get("maxResults") || "10", 10) || 10))

  const gbQuery = buildGoogleQuery(rawQuery, mode)
  const cacheKey = `${gbQuery}|${startIndex}|${maxResults}`
  const cached = gbSearchCache.get(cacheKey)
  const apiKey = process.env.GOOGLE_BOOKS_API_KEY?.trim()

  let payload: { totalItems?: number; items?: GoogleVolume[] }
  if (cached && Date.now() - cached.ts < 5 * 60_000) {
    payload = { totalItems: cached.totalItems, items: cached.items }
  } else {
    const params = new URLSearchParams({
      q: gbQuery,
      startIndex: String(startIndex),
      maxResults: String(maxResults),
      printType: "books",
    })
    if (apiKey) params.set("key", apiKey)

    const url = `https://www.googleapis.com/books/v1/volumes?${params.toString()}`
    let res: Response | null = null
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        res = await fetch(url, { cache: "no-store" })
        if ((res.status === 429 || res.status >= 500) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 1200))
          continue
        }
        break
      } catch {
        if (attempt === 1) {
          throw new HttpError(502, "Could not reach Google Books API. Please try again.")
        }
        await new Promise((r) => setTimeout(r, 1200))
      }
    }

    if (!res) throw new HttpError(502, "Could not reach Google Books API.")
    if (res.status === 429) {
      throw new HttpError(
        429,
        apiKey
          ? "Google Books rate limit reached. Please wait a moment and try again."
          : "Google Books public quota exceeded. Set GOOGLE_BOOKS_API_KEY on the server for higher limits, or try again shortly.",
      )
    }
    if (!res.ok) {
      throw new HttpError(502, `Google Books API returned HTTP ${res.status}.`)
    }

    payload = (await res.json()) as { totalItems?: number; items?: GoogleVolume[] }
    gbSearchCache.set(cacheKey, {
      ts: Date.now(),
      totalItems: payload.totalItems ?? (payload.items?.length ?? 0),
      items: payload.items ?? [],
    })
  }
  const existingBooks = await db.book.findMany({
    select: {
      id: true,
      title: true,
      author: true,
      isbn: true,
      isbn10: true,
      publisher: true,
      edition: true,
      publishedYear: true,
      googleVolumeId: true,
      copies: { select: { status: true } },
    },
  })

  const items: GoogleBookCandidate[] = (payload.items ?? []).map((vol) => {
    const info = vol.volumeInfo ?? {}
    const fullTitle = info.subtitle ? `${info.title ?? "Untitled"}: ${info.subtitle}` : (info.title ?? "Untitled")
    const authors = info.authors?.length ? info.authors.join(", ") : "Unknown Author"
    const publisher = info.publisher?.trim() || "Unknown Publisher"
    const publishedDate = info.publishedDate ?? null
    const publishedYear = extractYear(publishedDate)
    const ids = info.industryIdentifiers ?? []
    const isbn13 = normalizeIsbn(ids.find((i) => i.type === "ISBN_13")?.identifier)
    const isbn10 = normalizeIsbn(ids.find((i) => i.type === "ISBN_10")?.identifier)
    const rawThumb = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || null
    const coverImage = rawThumb ? rawThumb.replace(/^http:\/\//i, "https://") : null
    const infoLink = info.infoLink ?? null
    const previewLink = info.previewLink ?? null
    const previewStatus = computePreviewStatus(vol.accessInfo?.viewability, previewLink, infoLink)
    const description = info.description?.trim() || ""

    const dup = classifyDuplicate(
      { googleVolumeId: vol.id, title: fullTitle, authors, isbn13, isbn10, publisher, publishedYear },
      existingBooks,
    )

    return {
      googleVolumeId: vol.id,
      title: fullTitle,
      authors,
      publisher,
      publishedDate,
      publishedYear,
      edition: null,
      isbn13,
      isbn10,
      description,
      coverImage,
      previewStatus,
      infoLink,
      previewLink,
      missingFields: missingFieldsOf({ isbn13, isbn10, publisher, description, coverImage, publishedYear }),
      duplicateStatus: dup.status,
      duplicateReason: dup.reason,
      existingMatch: dup.existingMatch,
    }
  })

  return ok({
    totalItems: payload.totalItems ?? items.length,
    startIndex,
    maxResults,
    items,
  })
}

async function ensurePendingCategoryId(): Promise<string> {
  const existing = await db.category.findFirst({
    where: { name: { in: ["Pending Classification", "General", "Computer Science"] } },
    orderBy: { name: "asc" },
  })
  if (existing) return existing.id
  const created = await db.category.create({ data: { name: "Pending Classification" } })
  return created.id
}

type ImportItemInput = {
  googleVolumeId?: string | null
  title: string
  authors: string
  publisher?: string | null
  edition?: string | null
  publishedYear?: string | null
  isbn13?: string | null
  isbn10?: string | null
  description?: string | null
  coverImage?: string | null
  previewStatus?: PreviewStatus | null
  infoLink?: string | null
  previewLink?: string | null
  shelfLocation?: string | null
  allowEdition?: boolean
}

async function insertBookMetadataOnly(
  item: ImportItemInput,
  fallbackCategoryId: string,
  existingBooks: ExistingBookRow[],
): Promise<{ status: "imported" | "skipped"; id?: string; reason?: string }> {
  const title = (item.title || "").trim()
  const authors = (item.authors || "").trim() || "Unknown Author"
  if (!title) throw new Error("Title is required")

  const isbn13 = normalizeIsbn(item.isbn13)
  const isbn10 = normalizeIsbn(item.isbn10)
  const primaryIsbn = isbn13 || isbn10 || null

  const dup = classifyDuplicate(
    {
      googleVolumeId: item.googleVolumeId,
      title,
      authors,
      isbn13,
      isbn10,
      publisher: item.publisher,
      publishedYear: item.publishedYear,
    },
    existingBooks,
  )

  if (dup.status === "EXACT_DUPLICATE") {
    return { status: "skipped", reason: dup.reason || "Exact duplicate already exists" }
  }
  if ((dup.status === "DIFFERENT_EDITION" || dup.status === "POSSIBLE_DUPLICATE") && !item.allowEdition) {
    return { status: "skipped", reason: dup.reason || "Possible duplicate skipped" }
  }

  const previewUrl = item.previewLink || item.infoLink || null
  const digitalStatus = previewUrl ? "ACCESS_VIA_PUBLISHER" : "SOFT_COPY_NOT_AVAILABLE"

  const cleanTitle = title.slice(0, 240)
  const cleanAuthor = authors.slice(0, 200)
  const cleanPublisher = (item.publisher || "").trim() || "Unknown Publisher"
  const searchText = [cleanTitle, cleanAuthor, primaryIsbn, cleanPublisher]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()

  // Note: NEVER creates BookCopy, Borrowing, or Reservation records.
  // NEVER invents departmentId, subjectId, semester, or academic scheme.
  const created = await db.book.create({
    data: {
      title: cleanTitle,
      author: cleanAuthor,
      isbn: primaryIsbn,
      isbn10: isbn10 && isbn10 !== primaryIsbn ? isbn10 : null,
      googleVolumeId: item.googleVolumeId || null,
      coverImage: item.coverImage || null,
      coverSource: item.googleVolumeId ? "Google Books API" : null,
      coverIsbn: primaryIsbn,
      publisher: cleanPublisher,
      edition: item.edition?.trim() || null,
      publishedYear: extractYear(item.publishedYear),
      description: (item.description || "").trim() || "Imported bibliographic metadata — pending academic classification.",
      searchText,
      categoryId: fallbackCategoryId,
      departmentId: null,
      subjectId: null,
      shelfLocation: (item.shelfLocation || "").trim() || "Pending Shelving",
      digitalStatus,
      digitalUrl: previewUrl,
      previewStatus: item.previewStatus || (previewUrl ? "INFO_ONLY" : "NO_PREVIEW"),
      infoLink: item.infoLink || null,
      previewLink: item.previewLink || null,
      pendingClassification: true,
      sourceName: item.googleVolumeId ? "Google Books Volumes API" : "CSV Catalogue Import",
      sourceUrl: item.infoLink || null,
      verificationStatus: "NEEDS_VERIFICATION",
      isDemoInventory: false,
    },
  })

  // Track in memory so subsequent items in the same batch also deduplicate against it
  existingBooks.push({
    id: created.id,
    title: created.title,
    author: created.author,
    isbn: created.isbn,
    isbn10: created.isbn10,
    publisher: created.publisher,
    edition: created.edition,
    publishedYear: created.publishedYear,
    googleVolumeId: created.googleVolumeId,
    copies: [],
  })

  return { status: "imported", id: created.id }
}

export async function importGoogleBooks(req: Request, sessionId: string) {
  await requireRole("LIBRARIAN", "ADMIN")
  const body = await parseBody(req)
  const items = Array.isArray(body.items) ? (body.items as ImportItemInput[]) : []
  if (items.length === 0) throw new HttpError(422, "Select at least one book to import.")
  if (items.length > 100) throw new HttpError(422, "Maximum 100 books per import batch.")

  const fallbackCategoryId = await ensurePendingCategoryId()
  const existingBooks = await db.book.findMany({
    select: {
      id: true,
      title: true,
      author: true,
      isbn: true,
      isbn10: true,
      publisher: true,
      edition: true,
      publishedYear: true,
      googleVolumeId: true,
      copies: { select: { status: true } },
    },
  })

  let imported = 0
  let skipped = 0
  const errors: { index: number; title: string; error: string }[] = []

  for (let i = 0; i < items.length; i++) {
    try {
      const res = await insertBookMetadataOnly(items[i], fallbackCategoryId, existingBooks)
      if (res.status === "imported") imported++
      else skipped++
    } catch (err) {
      errors.push({
        index: i + 1,
        title: items[i]?.title || "Untitled",
        error: err instanceof Error ? err.message : "Failed to import",
      })
    }
  }

  await audit(sessionId, "GOOGLE_BOOKS_IMPORT", `Imported ${imported} book(s), skipped ${skipped}, errors ${errors.length}`)
  return ok({ imported, skipped, errors })
}

export async function csvTemplate() {
  await requireRole("LIBRARIAN", "ADMIN")
  const csv = [
    "title,author,isbn,publisher,edition,publishedYear,description,shelfLocation",
    '"Operating System Concepts","Abraham Silberschatz, Peter B. Galvin","9781119800361","Wiley","10th Edition","2018","Core textbook on operating systems.","Pending Shelving"',
  ].join("\n")

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="campusshelf-books-template.csv"',
    },
  })
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else {
      if (ch === '"') {
        inQuotes = true
      } else if (ch === ",") {
        row.push(field.trim())
        field = ""
      } else if (ch === "\r" && next === "\n") {
        row.push(field.trim())
        if (row.some((c) => c !== "")) rows.push(row)
        row = []
        field = ""
        i++
      } else if (ch === "\n" || ch === "\r") {
        row.push(field.trim())
        if (row.some((c) => c !== "")) rows.push(row)
        row = []
        field = ""
      } else {
        field += ch
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim())
    if (row.some((c) => c !== "")) rows.push(row)
  }
  return rows
}

type CsvPreviewRow = {
  rowNumber: number
  valid: boolean
  errors: string[]
  title: string
  author: string
  isbn: string | null
  publisher: string
  edition: string | null
  publishedYear: string | null
  description: string
  shelfLocation: string
  duplicateStatus: DuplicateStatus
  duplicateReason: string | null
  existingMatch: ExistingMatchSummary | null
}

async function buildCsvPreview(csvText: string): Promise<CsvPreviewRow[]> {
  const parsed = parseCsvRows(csvText)
  if (parsed.length < 2) {
    throw new HttpError(422, "CSV must include a header row and at least one data row.")
  }

  const header = parsed[0].map((h) => h.toLowerCase().replace(/\s+/g, ""))
  const col = (name: string) => header.indexOf(name.toLowerCase())
  const iTitle = col("title")
  const iAuthor = col("author")
  if (iTitle === -1 || iAuthor === -1) {
    throw new HttpError(422, 'CSV header must include at least "title" and "author" columns.')
  }
  const iIsbn = col("isbn")
  const iPub = col("publisher")
  const iEd = col("edition")
  const iYear = col("publishedyear")
  const iDesc = col("description")
  const iShelf = col("shelflocation")

  const existingBooks = await db.book.findMany({
    select: {
      id: true,
      title: true,
      author: true,
      isbn: true,
      isbn10: true,
      publisher: true,
      edition: true,
      publishedYear: true,
      googleVolumeId: true,
      copies: { select: { status: true } },
    },
  })

  const out: CsvPreviewRow[] = []
  for (let r = 1; r < parsed.length; r++) {
    const cells = parsed[r]
    const rowNumber = r + 1
    const title = (cells[iTitle] ?? "").trim()
    const author = (cells[iAuthor] ?? "").trim()
    const rawIsbn = iIsbn >= 0 ? (cells[iIsbn] ?? "").trim() : ""
    const isbn = rawIsbn ? normalizeIsbn(rawIsbn) : null
    const publisher = iPub >= 0 ? (cells[iPub] ?? "").trim() : ""
    const edition = iEd >= 0 ? (cells[iEd] ?? "").trim() || null : null
    const rawYear = iYear >= 0 ? (cells[iYear] ?? "").trim() : ""
    const publishedYear = rawYear ? extractYear(rawYear) : null
    const description = iDesc >= 0 ? (cells[iDesc] ?? "").trim() : ""
    const shelfLocation = iShelf >= 0 ? (cells[iShelf] ?? "").trim() || "Pending Shelving" : "Pending Shelving"

    const rowErrors: string[] = []
    if (title.length < 2) rowErrors.push("Title is required (min 2 chars)")
    if (author.length < 2) rowErrors.push("Author is required (min 2 chars)")
    if (rawIsbn && !isbn) rowErrors.push(`Invalid ISBN "${rawIsbn}" (must be 10 or 13 digits)`)
    if (rawYear && !publishedYear) rowErrors.push(`Invalid publication year "${rawYear}"`)

    const dup =
      rowErrors.length === 0
        ? classifyDuplicate(
            {
              title,
              authors: author,
              isbn13: isbn?.length === 13 ? isbn : null,
              isbn10: isbn?.length === 10 ? isbn : null,
              publisher,
              publishedYear,
            },
            existingBooks,
          )
        : { status: "NEW_RECORD" as DuplicateStatus, reason: null, existingMatch: null }

    out.push({
      rowNumber,
      valid: rowErrors.length === 0,
      errors: rowErrors,
      title,
      author,
      isbn,
      publisher: publisher || "Unknown Publisher",
      edition,
      publishedYear,
      description,
      shelfLocation,
      duplicateStatus: dup.status,
      duplicateReason: dup.reason,
      existingMatch: dup.existingMatch,
    })
  }
  return out
}

export async function previewCsvImport(req: Request) {
  await requireRole("LIBRARIAN", "ADMIN")
  const body = await parseBody(req)
  const csvText = typeof body.csv === "string" ? body.csv : ""
  if (!csvText.trim()) throw new HttpError(422, "CSV content is empty.")
  const rows = await buildCsvPreview(csvText)
  return ok({ rows })
}

export async function executeCsvImport(req: Request, sessionId: string) {
  await requireRole("LIBRARIAN", "ADMIN")
  const body = await parseBody(req)
  const csvText = typeof body.csv === "string" ? body.csv : ""
  const allowEditions = Boolean(body.allowEditions)
  if (!csvText.trim()) throw new HttpError(422, "CSV content is empty.")

  const rows = await buildCsvPreview(csvText)
  const fallbackCategoryId = await ensurePendingCategoryId()
  const existingBooks = await db.book.findMany({
    select: {
      id: true,
      title: true,
      author: true,
      isbn: true,
      isbn10: true,
      publisher: true,
      edition: true,
      publishedYear: true,
      googleVolumeId: true,
      copies: { select: { status: true } },
    },
  })

  let imported = 0
  let skipped = 0
  const failedRows: { rowNumber: number; title: string; error: string }[] = []

  for (const r of rows) {
    if (!r.valid) {
      failedRows.push({ rowNumber: r.rowNumber, title: r.title || "(empty)", error: r.errors.join("; ") })
      continue
    }
    try {
      const res = await insertBookMetadataOnly(
        {
          title: r.title,
          authors: r.author,
          isbn13: r.isbn?.length === 13 ? r.isbn : null,
          isbn10: r.isbn?.length === 10 ? r.isbn : null,
          publisher: r.publisher,
          edition: r.edition,
          publishedYear: r.publishedYear,
          description: r.description,
          shelfLocation: r.shelfLocation,
          allowEdition: allowEditions,
        },
        fallbackCategoryId,
        existingBooks,
      )
      if (res.status === "imported") imported++
      else skipped++
    } catch (err) {
      failedRows.push({
        rowNumber: r.rowNumber,
        title: r.title,
        error: err instanceof Error ? err.message : "Database insert failed",
      })
    }
  }

  await audit(sessionId, "CSV_BOOKS_IMPORT", `CSV import: ${imported} imported, ${skipped} skipped, ${failedRows.length} failed`)
  return ok({ imported, skipped, failedRows })
}
