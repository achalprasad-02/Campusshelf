import { mkdir, writeFile } from "fs/promises"
import path from "path"
import { db } from "@/lib/db"
import { requireRole, HttpError } from "../auth"
import { audit, availabilityOf, bookInclude, ok, parseBody, requireEnum, requireInt, requireString } from "../helpers"
import { COPY_STATUSES } from "../constants"
import {
  lookupMultiSourceBookAccess,
  type AlternativeOpenTextbook,
  type MultiSourceEntry,
} from "./open-sources"

type Q = URLSearchParams

export async function computeSearchText(bookId: string): Promise<string> {
  const b = await db.book.findUnique({
    where: { id: bookId },
    include: { subject: true, category: true, department: true },
  })
  if (!b) return ""
  return [b.title, b.author, b.isbn, b.publisher, b.subject?.name, b.subject?.code, b.category?.name, b.department?.code]
    .filter(Boolean).join(" ").toLowerCase()
}

/**
 * Explore-page department mapping, built only from verified curriculum data:
 * a department's books are the titles shelved directly under it PLUS every
 * title linked to a subject that the department owns or that the VTU scheme
 * shares with it (`subject.alsoOfferedTo` — this is how common first-year
 * engineering subjects like BMATS101/BPOPS103 are mapped to CSE/ISE/AIML etc.).
 * A book stays a single record and surfaces under every department its
 * subject is mapped to — nothing is duplicated or guessed; subjects without
 * a verified mapping (e.g. Civil-stream first-year courses) remain only in
 * their own department until verified.
 */
async function mappedDepartmentWhere(departmentId: string) {
  const dept = await db.department.findUnique({ where: { id: departmentId } })
  if (!dept) throw new HttpError(404, "Department not found")
  return {
    OR: [
      { departmentId },
      { subject: { OR: [{ departmentId }, { alsoOfferedTo: { contains: dept.code } }] } },
    ],
  }
}

/**
 * Filter source of truth for the Explore Books page: departments that are
 * actually backed by the book catalogue (mapped count > 0) and, per
 * department, the subjects that actually have books (owned or shared via
 * alsoOfferedTo). Counts come straight from the catalogue tables — no
 * placeholder records. Subjects from other schemes carry no books and are
 * therefore never listed, so schemes stay unmixed.
 */
export async function catalogueFilters() {
  const [departments, subjects, books] = await Promise.all([
    db.department.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, hasVerifiedData: true, dataNote: true },
    }),
    db.subject.findMany({
      select: { id: true, code: true, name: true, semester: true, departmentId: true, alsoOfferedTo: true },
      orderBy: [{ semester: "asc" }, { code: "asc" }],
    }),
    /* curated public catalogue only — non-book records (exercise text,
       bibliographic fragments) never count towards a department or subject */
    db.book.findMany({ where: { catalogueHidden: false }, select: { departmentId: true, subjectId: true } }),
  ])

  const bookCountBySubject = new Map<string, number>()
  for (const b of books) {
    if (!b.subjectId) continue
    bookCountBySubject.set(b.subjectId, (bookCountBySubject.get(b.subjectId) ?? 0) + 1)
  }

  const subjectsByDepartment: Record<
    string,
    { id: string; code: string | null; name: string; semester: number; bookCount: number }[]
  > = {}

  const items = departments.map((d) => {
    const mappedSubjects = subjects.filter(
      (s) =>
        s.departmentId === d.id ||
        (s.alsoOfferedTo !== null &&
          s.alsoOfferedTo.split(",").map((c) => c.trim()).includes(d.code)),
    )
    const mappedSubjectIds = new Set(mappedSubjects.map((s) => s.id))
    const directCount = books.filter((b) => b.departmentId === d.id).length
    const viaSubjectCount = books.filter(
      (b) => b.subjectId !== null && mappedSubjectIds.has(b.subjectId) && b.departmentId !== d.id,
    ).length

    subjectsByDepartment[d.id] = mappedSubjects
      .map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        semester: s.semester,
        bookCount: bookCountBySubject.get(s.id) ?? 0,
      }))
      .filter((s) => s.bookCount > 0)

    return {
      id: d.id,
      code: d.code,
      name: d.name,
      hasVerifiedData: d.hasVerifiedData,
      dataNote: d.dataNote,
      bookCount: directCount + viaSubjectCount,
    }
  })

  return ok({
    departments: items.filter((d) => d.bookCount > 0),
    subjectsByDepartment,
  })
}

export async function listBooks(q: Q, isStaff: boolean) {
  const query = q.get("query")?.trim()
  const departmentId = q.get("departmentId") || undefined
  const categoryId = q.get("categoryId") || undefined
  const subjectId = q.get("subjectId") || undefined
  const availability = q.get("availability") || undefined
  const author = q.get("author")?.trim()
  const isbn = q.get("isbn")?.trim()
  const title = q.get("title")?.trim()
  const sort = q.get("sort") || "title"
  const page = Math.max(1, parseInt(q.get("page") || "1", 10) || 1)
  const perPage = Math.min(48, Math.max(6, parseInt(q.get("perPage") || "12", 10) || 12))

  const where: Record<string, unknown> = { catalogueHidden: false }
  if (query) {
    where.searchText = { contains: query.toLowerCase() }
  }
  if (departmentId) Object.assign(where, await mappedDepartmentWhere(departmentId))
  if (categoryId) where.categoryId = categoryId
  if (subjectId) where.subjectId = subjectId
  if (author) where.author = { contains: author.toLowerCase() }
  if (isbn) where.isbn = { contains: isbn }
  if (title) where.title = { contains: title.toLowerCase() }

  const orderBy =
    sort === "title_desc" ? { title: "desc" as const }
    : sort === "newest" ? { createdAt: "desc" as const }
    : sort === "author" ? { author: "asc" as const }
    : { title: "asc" as const }

  const [total, all] = await Promise.all([
    db.book.count({ where }),
    db.book.findMany({
      where,
      include: bookInclude,
      orderBy,
      skip: (page - 1) * perPage,
      take: perPage,
    }),
  ])

  let items = all.map((b) => ({
    ...availabilityOf(b),
    id: b.id,
    title: b.title,
    author: b.author,
    isbn: b.isbn,
    coverImage: b.coverImage,
    coverSource: b.coverSource,
    coverIsbn: b.coverIsbn,
    publisher: b.publisher,
    edition: b.edition,
    description: b.description,
    shelfLocation: b.shelfLocation,
    createdAt: b.createdAt,
    category: b.category,
    subject: b.subject,
    department: b.department,
    /* digital-access status surfaces on catalogue cards; the URL/note stay
       book-verified values from the database — never assembled client-side */
    digitalStatus: b.digitalStatus,
    digitalUrl: b.digitalUrl,
    digitalNote: b.digitalNote,
    googleVolumeId: b.googleVolumeId,
    previewStatus: b.previewStatus,
    infoLink: b.infoLink,
    previewLink: b.previewLink,
  }))

  if (availability === "available") items = items.filter((b) => b.availableCopies > 0)
  if (availability === "unavailable") items = items.filter((b) => b.availableCopies === 0)
  if (sort === "availability") {
    items.sort((a, b) => b.availableCopies - a.availableCopies)
  }

  return ok({
    items,
    total,
    page,
    perPage,
    totalPages: Math.max(1, Math.ceil(total / perPage)),
  })
}

export async function getBook(id: string, session: { id: string; role: string } | null) {
  const book = await db.book.findUnique({
    where: { id },
    include: {
      category: true,
      subject: { include: { department: true } },
      department: true,
      copies: { orderBy: { accessionNumber: "asc" } },
    },
  })
  if (!book) throw new HttpError(404, "Book not found")

  let saved = false
  let myReservation: Record<string, unknown> | null = null
  if (session && session.role === "STUDENT") {
    const s = await db.savedBook.findUnique({ where: { userId_bookId: { userId: session.id, bookId: id } } })
    saved = !!s
    const r = await db.reservation.findFirst({
      where: { userId: session.id, bookId: id, status: { in: ["PENDING", "APPROVED", "READY"] } },
    })
    myReservation = r
  }

  /* Digital Book Access is driven solely by the book's own verified
     digitalStatus/digitalUrl fields — no subject-level resource lists are
     attached to a book detail record, so only an exact bibliographic match
     can ever surface here. */

  const { copies, ...rest } = book
  const isStaff = session && session.role !== "STUDENT"
  return ok({
    book: {
      ...availabilityOf(book),
      ...rest,
      /* staff see full copy records; students see per-copy availability status only */
      copies: isStaff
        ? copies
        : copies.map((c) => ({ id: c.id, status: c.status })),
    },
    saved,
    myReservation,
  })
}

type GoogleVolumeAccessPayload = {
  id?: string
  volumeInfo?: {
    title?: string
    subtitle?: string
    previewLink?: string
    infoLink?: string
    industryIdentifiers?: Array<{ type?: string; identifier?: string }>
  }
  accessInfo?: {
    viewability?: string
    embeddable?: boolean
    publicDomain?: boolean
    webReaderLink?: string
    accessViewStatus?: string
  }
}

export type OverallBookAccessStatus =
  | "FULL_ONLINE_ACCESS"
  | "LIMITED_PREVIEW"
  | "ONLINE_BORROWING"
  | "PHYSICAL_ONLY"
  | "UNAVAILABLE"

export type BookOnlineAccessInfo = {
  bookId: string
  overallStatus: OverallBookAccessStatus
  googleVolumeId: string | null
  isbn: string | null
  isbn10: string | null
  edition: string | null
  viewability: "ALL_PAGES" | "PARTIAL" | "NO_PAGES" | "UNKNOWN"
  embeddable: boolean
  embeddedMode: "FULL" | "PARTIAL" | "NONE"
  viewerIdentifier: string | null
  previewLink: string | null
  webReaderLink: string | null
  infoLink: string | null
  apiStatus: "LIVE" | "CACHED" | "RATE_LIMITED" | "UNAVAILABLE" | "NO_IDENTIFIER"
  availableCopies: number
  totalCopies: number
  isExpired: boolean
  digitalLicense: string | null
  digitalExpiresAt: string | null
  digitalResourceId: string | null
  digitalUnavailableReason: string | null
  sources: MultiSourceEntry[]
  alternatives: AlternativeOpenTextbook[]
  campusDigital: {
    available: boolean
    status: string
    url: string | null
    title: string | null
    sourceName: string | null
    documentType: string | null
    note: string | null
  }
}

const ONLINE_ACCESS_CACHE_TTL_MS = 30 * 60 * 1000
type GoogleCachedPayload = {
  bookId: string
  googleVolumeId: string | null
  isbn: string | null
  isbn10: string | null
  edition: string | null
  viewability: "ALL_PAGES" | "PARTIAL" | "NO_PAGES" | "UNKNOWN"
  embeddable: boolean
  embeddedMode: "FULL" | "PARTIAL" | "NONE"
  viewerIdentifier: string | null
  previewLink: string | null
  webReaderLink: string | null
  infoLink: string | null
}
const onlineAccessCache = new Map<
  string,
  { expiresAt: number; payload: GoogleCachedPayload }
>()

function cleanIsbnValue(raw: string | null | undefined): string | null {
  if (!raw) return null
  const clean = raw.replace(/[^0-9Xx]/g, "").toUpperCase()
  return clean.length === 10 || clean.length === 13 ? clean : null
}

function normTitleText(raw: string | null | undefined): string {
  return (raw ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function matchesVolumeIsbn(vol: GoogleVolumeAccessPayload, isbn13: string | null, isbn10: string | null): boolean {
  const ids = (vol.volumeInfo?.industryIdentifiers ?? [])
    .map((x) => cleanIsbnValue(x.identifier))
    .filter((x): x is string => Boolean(x))
  if (ids.length === 0) return false
  return Boolean((isbn13 && ids.includes(isbn13)) || (isbn10 && ids.includes(isbn10)))
}

export async function getBookOnlineAccess(id: string) {
  const book = await db.book.findUnique({
    where: { id },
    include: {
      subject: { select: { id: true, code: true, name: true, semester: true } },
      copies: { select: { id: true, status: true } },
    },
  })
  if (!book) throw new HttpError(404, "Book not found")

  const avail = availabilityOf(book)
  const now = Date.now()
  const isExpired = Boolean(book.digitalExpiresAt && book.digitalExpiresAt.getTime() < now)

  // 1. Check authorised CampusShelf digital copy (linked resource, book.digitalUrl, or subject match)
  let campusDigital: BookOnlineAccessInfo["campusDigital"] = {
    available: false,
    status: isExpired ? "SOFT_COPY_NOT_AVAILABLE" : (book.digitalStatus ?? "SOFT_COPY_NOT_AVAILABLE"),
    url: isExpired ? null : (book.digitalUrl ?? null),
    title: book.title,
    sourceName: "CampusShelf Library",
    documentType: book.digitalUrl?.toLowerCase().endsWith(".pdf") ? "PDF" : null,
    note: isExpired
      ? `Digital access expired on ${book.digitalExpiresAt!.toISOString().slice(0, 10)}.`
      : (book.digitalUnavailableReason ?? book.digitalNote ?? null),
  }

  if (!isExpired && book.digitalResourceId) {
    const linkedRes = await db.digitalResource.findFirst({
      where: { id: book.digitalResourceId, status: "APPROVED" },
      select: { id: true, title: true, link: true, sourceName: true, documentType: true },
    })
    if (linkedRes?.link) {
      campusDigital = {
        available: true,
        status: "READ_ONLINE",
        url: linkedRes.link,
        title: linkedRes.title,
        sourceName: linkedRes.sourceName ?? "CampusShelf Digital Library",
        documentType: linkedRes.documentType ?? (linkedRes.link.toLowerCase().endsWith(".pdf") ? "PDF" : null),
        note: book.digitalNote ?? "Authorised digital copy linked from the CampusShelf Digital Library.",
      }
    }
  } else if (
    !isExpired &&
    (book.digitalStatus === "READ_ONLINE" || book.digitalStatus === "ACCESS_VIA_PUBLISHER") &&
    book.digitalUrl
  ) {
    campusDigital.available = true
  } else if (!isExpired && book.subjectId && book.digitalStatus !== "DIGITAL_ACCESS_RESTRICTED") {
    const candidates = await db.digitalResource.findMany({
      where: {
        subjectId: book.subjectId,
        status: "APPROVED",
      },
      select: {
        id: true,
        title: true,
        type: true,
        link: true,
        sourceName: true,
        documentType: true,
      },
      take: 25,
    })
    const bookNorm = normTitleText(book.title)
    const matched = candidates.find((res) => {
      const resNorm = normTitleText(res.title)
      if (!bookNorm || !resNorm) return false
      const isExactOrStrongMatch =
        resNorm === bookNorm ||
        (bookNorm.length >= 10 && resNorm.includes(bookNorm)) ||
        (resNorm.length >= 10 && bookNorm.includes(resNorm))
      return isExactOrStrongMatch && Boolean(res.link)
    })
    if (matched) {
      campusDigital = {
        available: true,
        status: "READ_ONLINE",
        url: matched.link,
        title: matched.title,
        sourceName: matched.sourceName ?? "CampusShelf Digital Library",
        documentType: matched.documentType ?? (matched.link.toLowerCase().endsWith(".pdf") ? "PDF" : null),
        note: "Authorised digital copy linked from the CampusShelf Digital Library.",
      }
    }
  }

  // 2. Prepare identifiers and run Google Books + Multi-Source lookups in parallel
  const isbn13 = cleanIsbnValue(book.isbn)
  const isbn10 = cleanIsbnValue(book.isbn10)
  const lookupIsbn = isbn13 || isbn10
  const fallbackIdentifier = book.googleVolumeId || (lookupIsbn ? `ISBN:${lookupIsbn}` : null)

  const multiSourcePromise = lookupMultiSourceBookAccess({
    id: book.id,
    title: book.title,
    author: book.author,
    isbn13,
    isbn10,
    edition: book.edition,
    subjectName: book.subject?.name ?? null,
  })

  const lookupGoogleBooks = async (): Promise<{
    payload: GoogleCachedPayload
    apiStatus: BookOnlineAccessInfo["apiStatus"]
  }> => {
    const buildFallback = (apiStatus: BookOnlineAccessInfo["apiStatus"]): GoogleCachedPayload => {
      const storedStatus = (book.previewStatus ?? "").toUpperCase()
      const viewability: GoogleCachedPayload["viewability"] =
        storedStatus === "FULL_PREVIEW"
          ? "ALL_PAGES"
          : storedStatus === "LIMITED_PREVIEW"
            ? "PARTIAL"
            : "NO_PAGES"
      const canTryEmbed = Boolean(fallbackIdentifier && (viewability === "ALL_PAGES" || viewability === "PARTIAL"))
      return {
        bookId: book.id,
        googleVolumeId: book.googleVolumeId ?? null,
        isbn: book.isbn ?? null,
        isbn10: book.isbn10 ?? null,
        edition: book.edition ?? null,
        viewability,
        embeddable: canTryEmbed,
        embeddedMode:
          viewability === "ALL_PAGES" && canTryEmbed
            ? "FULL"
            : viewability === "PARTIAL" && canTryEmbed
              ? "PARTIAL"
              : "NONE",
        viewerIdentifier: fallbackIdentifier,
        previewLink: viewability === "ALL_PAGES" || viewability === "PARTIAL" ? (book.previewLink ?? null) : null,
        webReaderLink: null,
        infoLink: book.infoLink ?? null,
      }
    }

    if (!book.googleVolumeId && !lookupIsbn) {
      return { payload: buildFallback("NO_IDENTIFIER"), apiStatus: "NO_IDENTIFIER" }
    }

    const cached = onlineAccessCache.get(book.id)
    if (cached && cached.expiresAt > Date.now()) {
      return { payload: cached.payload, apiStatus: "CACHED" }
    }

    const apiKey = process.env.GOOGLE_BOOKS_API_KEY?.trim()
    try {
      let matchedVol: GoogleVolumeAccessPayload | null = null
      if (book.googleVolumeId) {
        const params = new URLSearchParams()
        if (apiKey) params.set("key", apiKey)
        const qs = params.toString()
        const url = `https://www.googleapis.com/books/v1/volumes/${encodeURIComponent(book.googleVolumeId)}${qs ? `?${qs}` : ""}`
        const res = await fetch(url, { next: { revalidate: 1800 } })
        if (res.status === 429) return { payload: buildFallback("RATE_LIMITED"), apiStatus: "RATE_LIMITED" }
        if (!res.ok) return { payload: buildFallback("UNAVAILABLE"), apiStatus: "UNAVAILABLE" }
        matchedVol = (await res.json()) as GoogleVolumeAccessPayload
      } else if (lookupIsbn) {
        const params = new URLSearchParams({ q: `isbn:${lookupIsbn}`, maxResults: "5" })
        if (apiKey) params.set("key", apiKey)
        const url = `https://www.googleapis.com/books/v1/volumes?${params.toString()}`
        const res = await fetch(url, { next: { revalidate: 1800 } })
        if (res.status === 429) return { payload: buildFallback("RATE_LIMITED"), apiStatus: "RATE_LIMITED" }
        if (!res.ok) return { payload: buildFallback("UNAVAILABLE"), apiStatus: "UNAVAILABLE" }
        const data = (await res.json()) as { items?: GoogleVolumeAccessPayload[] }
        matchedVol = (data.items ?? []).find((v) => matchesVolumeIsbn(v, isbn13, isbn10)) ?? null
      }

      if (!matchedVol) {
        const emptyPayload: GoogleCachedPayload = {
          bookId: book.id,
          googleVolumeId: book.googleVolumeId ?? null,
          isbn: book.isbn ?? null,
          isbn10: book.isbn10 ?? null,
          edition: book.edition ?? null,
          viewability: "NO_PAGES",
          embeddable: false,
          embeddedMode: "NONE",
          viewerIdentifier: fallbackIdentifier,
          previewLink: null,
          webReaderLink: null,
          infoLink: book.infoLink ?? null,
        }
        onlineAccessCache.set(book.id, { expiresAt: Date.now() + ONLINE_ACCESS_CACHE_TTL_MS, payload: emptyPayload })
        return { payload: emptyPayload, apiStatus: "LIVE" }
      }

      const rawViewability = (matchedVol.accessInfo?.viewability ?? "NO_PAGES").toUpperCase()
      const viewability: GoogleCachedPayload["viewability"] =
        rawViewability === "ALL_PAGES"
          ? "ALL_PAGES"
          : rawViewability === "PARTIAL"
            ? "PARTIAL"
            : rawViewability === "NO_PAGES"
              ? "NO_PAGES"
              : "UNKNOWN"
      const embeddable = Boolean(matchedVol.accessInfo?.embeddable)
      const googleVolumeId = matchedVol.id ?? book.googleVolumeId ?? null
      const viewerIdentifier = googleVolumeId || (lookupIsbn ? `ISBN:${lookupIsbn}` : null)
      const embeddedMode: GoogleCachedPayload["embeddedMode"] =
        viewability === "ALL_PAGES" && embeddable && viewerIdentifier
          ? "FULL"
          : viewability === "PARTIAL" && embeddable && viewerIdentifier
            ? "PARTIAL"
            : "NONE"
      const hasReadablePreview = viewability === "ALL_PAGES" || viewability === "PARTIAL"
      const previewLink = hasReadablePreview
        ? (matchedVol.volumeInfo?.previewLink ?? book.previewLink ?? null)
        : null
      const webReaderLink = hasReadablePreview ? (matchedVol.accessInfo?.webReaderLink ?? null) : null
      const infoLink = matchedVol.volumeInfo?.infoLink ?? book.infoLink ?? null

      const nextPreviewStatus =
        viewability === "ALL_PAGES"
          ? "FULL_PREVIEW"
          : viewability === "PARTIAL"
            ? "LIMITED_PREVIEW"
            : infoLink
              ? "INFO_ONLY"
              : "NO_PREVIEW"
      if (
        book.previewStatus !== nextPreviewStatus ||
        (!book.googleVolumeId && googleVolumeId) ||
        (!book.infoLink && infoLink) ||
        (!book.previewLink && previewLink)
      ) {
        await db.book
          .update({
            where: { id: book.id },
            data: {
              previewStatus: nextPreviewStatus,
              googleVolumeId: book.googleVolumeId ?? googleVolumeId,
              infoLink: book.infoLink ?? infoLink,
              previewLink: book.previewLink ?? previewLink,
            },
          })
          .catch(() => undefined)
      }

      const payload: GoogleCachedPayload = {
        bookId: book.id,
        googleVolumeId,
        isbn: book.isbn ?? null,
        isbn10: book.isbn10 ?? null,
        edition: book.edition ?? null,
        viewability,
        embeddable,
        embeddedMode,
        viewerIdentifier,
        previewLink,
        webReaderLink,
        infoLink,
      }
      onlineAccessCache.set(book.id, { expiresAt: Date.now() + ONLINE_ACCESS_CACHE_TTL_MS, payload })
      return { payload, apiStatus: "LIVE" }
    } catch {
      return { payload: buildFallback("UNAVAILABLE"), apiStatus: "UNAVAILABLE" }
    }
  }

  const [googleResult, multiResult] = await Promise.all([lookupGoogleBooks(), multiSourcePromise])
  const g = googleResult.payload

  // Assemble unified source list in priority order
  const sources: MultiSourceEntry[] = []
  if (campusDigital.available && campusDigital.url) {
    sources.push({
      provider: "CampusShelf Digital Library",
      accessType: "FULL",
      matchConfidence: "EXACT_ISBN",
      url: campusDigital.url,
      embeddable: true,
      viewerKind: "CAMPUSSHELF_PDF",
      license: book.digitalLicense ?? "Institutional / Open Licence",
      note: campusDigital.note ?? "Authorised digital copy available in CampusShelf.",
    })
  }
  if (g.embeddedMode === "FULL" || g.embeddedMode === "PARTIAL" || g.infoLink) {
    sources.push({
      provider: "Google Books",
      accessType:
        g.embeddedMode === "FULL"
          ? "FULL"
          : g.embeddedMode === "PARTIAL"
            ? "PREVIEW"
            : "INFO_ONLY",
      matchConfidence: "EXACT_ISBN",
      url: g.previewLink ?? g.webReaderLink ?? g.infoLink ?? "#",
      embeddable: g.embeddable && g.embeddedMode !== "NONE",
      viewerKind: g.embeddedMode !== "NONE" ? "GOOGLE_BOOKS" : "EXTERNAL",
      note:
        g.embeddedMode === "FULL"
          ? "Full online view permitted via Google Books Embedded Viewer."
          : g.embeddedMode === "PARTIAL"
            ? "Limited preview pages permitted via Google Books Embedded Viewer."
            : "Book information page only on Google Books (no readable preview).",
    })
  }
  sources.push(...multiResult.sources)

  const hasFull =
    campusDigital.available ||
    g.embeddedMode === "FULL" ||
    sources.some((s) => s.accessType === "FULL")
  const hasPreview =
    g.embeddedMode === "PARTIAL" ||
    (!isExpired && book.digitalStatus === "PREVIEW_AVAILABLE" && Boolean(book.digitalUrl)) ||
    sources.some((s) => s.accessType === "PREVIEW")
  const hasBorrow = sources.some((s) => s.accessType === "BORROW")

  const overallStatus: OverallBookAccessStatus = hasFull
    ? "FULL_ONLINE_ACCESS"
    : hasPreview
      ? "LIMITED_PREVIEW"
      : hasBorrow
        ? "ONLINE_BORROWING"
        : avail.availableCopies > 0
          ? "PHYSICAL_ONLY"
          : "UNAVAILABLE"

  return ok({
    ...g,
    overallStatus,
    apiStatus: googleResult.apiStatus,
    availableCopies: avail.availableCopies,
    totalCopies: avail.totalCopies,
    isExpired,
    digitalLicense: book.digitalLicense ?? null,
    digitalExpiresAt: book.digitalExpiresAt ? book.digitalExpiresAt.toISOString() : null,
    digitalResourceId: book.digitalResourceId ?? null,
    digitalUnavailableReason: book.digitalUnavailableReason ?? null,
    sources,
    alternatives: multiResult.alternatives,
    campusDigital,
  } satisfies BookOnlineAccessInfo)
}

const DIGITAL_STATUS_VALUES = [
  "READ_ONLINE",
  "ACCESS_VIA_PUBLISHER",
  "PREVIEW_AVAILABLE",
  "DIGITAL_ACCESS_RESTRICTED",
  "SOFT_COPY_NOT_AVAILABLE",
] as const

export async function listLinkableDigitalResources(bookId: string) {
  const book = await db.book.findUnique({
    where: { id: bookId },
    select: { id: true, subjectId: true, departmentId: true },
  })
  if (!book) throw new HttpError(404, "Book not found")

  const resources = await db.digitalResource.findMany({
    where: { status: "APPROVED" },
    orderBy: [{ createdAt: "desc" }],
    select: {
      id: true,
      title: true,
      type: true,
      link: true,
      sourceName: true,
      documentType: true,
      subjectId: true,
      subject: { select: { code: true, name: true } },
    },
    take: 80,
  })

  // Prioritize same-subject resources at the top
  resources.sort((a, b) => {
    const aMatch = book.subjectId && a.subjectId === book.subjectId ? 0 : 1
    const bMatch = book.subjectId && b.subjectId === book.subjectId ? 0 : 1
    return aMatch - bMatch
  })

  return ok({ resources })
}

export async function updateBookDigitalAccess(id: string, req: Request, userId: string) {
  const body = await parseBody(req)
  const book = await db.book.findUnique({ where: { id } })
  if (!book) throw new HttpError(404, "Book not found")

  const digitalStatus = requireEnum(body.digitalStatus ?? book.digitalStatus, DIGITAL_STATUS_VALUES, "Digital access type")

  let digitalUrl = typeof body.digitalUrl === "string" ? body.digitalUrl.trim() : book.digitalUrl
  const digitalResourceId =
    typeof body.digitalResourceId === "string" && body.digitalResourceId.trim()
      ? body.digitalResourceId.trim()
      : null

  if (digitalResourceId) {
    const linked = await db.digitalResource.findUnique({
      where: { id: digitalResourceId },
      select: { id: true, link: true, status: true },
    })
    if (!linked) throw new HttpError(404, "Linked Digital Library resource not found")
    if (!digitalUrl) digitalUrl = linked.link
  }

  if (digitalUrl) {
    const valid =
      digitalUrl.startsWith("/") ||
      digitalUrl.startsWith("https://") ||
      digitalUrl.startsWith("http://")
    if (!valid) {
      throw new HttpError(422, "Digital URL must start with https://, http://, or /")
    }
  }

  if (
    (digitalStatus === "READ_ONLINE" || digitalStatus === "ACCESS_VIA_PUBLISHER") &&
    !digitalUrl &&
    !digitalResourceId
  ) {
    throw new HttpError(422, "Provide an authorised digital URL or link an existing Digital Library resource")
  }

  let digitalExpiresAt: Date | null = null
  if (typeof body.digitalExpiresAt === "string" && body.digitalExpiresAt.trim()) {
    const parsed = new Date(body.digitalExpiresAt.trim())
    if (Number.isNaN(parsed.getTime())) {
      throw new HttpError(422, "Invalid expiry date")
    }
    digitalExpiresAt = parsed
  }

  const digitalLicense =
    typeof body.digitalLicense === "string" && body.digitalLicense.trim()
      ? body.digitalLicense.trim().slice(0, 160)
      : null
  const digitalNote =
    typeof body.digitalNote === "string" && body.digitalNote.trim()
      ? body.digitalNote.trim().slice(0, 500)
      : null
  const digitalUnavailableReason =
    typeof body.digitalUnavailableReason === "string" && body.digitalUnavailableReason.trim()
      ? body.digitalUnavailableReason.trim().slice(0, 300)
      : null

  const updated = await db.book.update({
    where: { id },
    data: {
      digitalStatus,
      digitalUrl: digitalStatus === "SOFT_COPY_NOT_AVAILABLE" ? null : (digitalUrl || null),
      digitalResourceId: digitalStatus === "SOFT_COPY_NOT_AVAILABLE" ? null : digitalResourceId,
      digitalLicense,
      digitalNote,
      digitalExpiresAt,
      digitalUnavailableReason,
      lastChecked: new Date(),
    },
  })

  onlineAccessCache.delete(id)
  await audit(userId, "BOOK_DIGITAL_UPDATE", `Updated digital access (${digitalStatus}) for "${updated.title}"`)
  return ok({ book: updated })
}

export async function uploadBookDigitalFile(id: string, req: Request, userId: string) {
  const book = await db.book.findUnique({ where: { id } })
  if (!book) throw new HttpError(404, "Book not found")

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    throw new HttpError(400, "Expected multipart/form-data upload")
  }

  const file = formData.get("file")
  if (!(file instanceof File) || file.size === 0) {
    throw new HttpError(422, "Please select a PDF file to upload")
  }
  if (file.size > 25 * 1024 * 1024) {
    throw new HttpError(422, "PDF file must be 25 MB or smaller")
  }
  const lowerName = file.name.toLowerCase()
  if (!lowerName.endsWith(".pdf") && file.type !== "application/pdf") {
    throw new HttpError(422, "Only PDF files are supported for direct digital book uploads")
  }

  const safeBase = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 60)
  const relDir = path.join("uploads", "books")
  const absDir = path.join(process.cwd(), "public", relDir)
  const fileName = `${book.id}-${Date.now()}-${safeBase}`
  const absPath = path.join(absDir, fileName)
  const publicUrl = `/${relDir.replace(/\\/g, "/")}/${fileName}`

  try {
    await mkdir(absDir, { recursive: true })
    const bytes = new Uint8Array(await file.arrayBuffer())
    await writeFile(absPath, bytes)
  } catch {
    throw new HttpError(
      503,
      "Direct file upload is unavailable in this read-only runtime. Add an authorised HTTPS digital URL or link an existing Digital Library resource instead.",
    )
  }

  const licenseRaw = formData.get("license")
  const expiresRaw = formData.get("expiresAt")
  const noteRaw = formData.get("note")

  const digitalLicense =
    typeof licenseRaw === "string" && licenseRaw.trim()
      ? licenseRaw.trim().slice(0, 160)
      : "Licensed Institutional Copy"
  const digitalNote =
    typeof noteRaw === "string" && noteRaw.trim()
      ? noteRaw.trim().slice(0, 500)
      : "Licensed PDF uploaded by library staff for CampusShelf student reading."
  let digitalExpiresAt: Date | null = null
  if (typeof expiresRaw === "string" && expiresRaw.trim()) {
    const parsed = new Date(expiresRaw.trim())
    if (!Number.isNaN(parsed.getTime())) digitalExpiresAt = parsed
  }

  const updated = await db.book.update({
    where: { id },
    data: {
      digitalStatus: "READ_ONLINE",
      digitalUrl: publicUrl,
      digitalLicense,
      digitalNote,
      digitalExpiresAt,
      digitalUnavailableReason: null,
      lastChecked: new Date(),
    },
  })

  onlineAccessCache.delete(id)
  await audit(userId, "BOOK_DIGITAL_UPLOAD", `Uploaded licensed PDF "${file.name}" for "${updated.title}"`)
  return ok({ book: updated, url: publicUrl })
}

export async function createBook(req: Request, userId: string) {
  const body = await parseBody(req)
  const title = requireString(body.title, "Title", { min: 2, max: 160 })
  const author = requireString(body.author, "Author", { min: 2, max: 120 })
  const isbn = requireString(body.isbn, "ISBN", { min: 6, max: 24 })
  const publisher = requireString(body.publisher, "Publisher", { min: 2, max: 120 })
  const description = requireString(body.description, "Description", { min: 10, max: 1200 })
  const categoryId = requireString(body.categoryId, "Category")
  const subjectId = typeof body.subjectId === "string" && body.subjectId ? body.subjectId : null
  const departmentId = typeof body.departmentId === "string" && body.departmentId ? body.departmentId : null
  const shelfLocation = requireString(body.shelfLocation, "Shelf location", { min: 1, max: 40 })
  const edition = typeof body.edition === "string" ? body.edition.slice(0, 40) : null
  const copies = requireInt(body.copies ?? 1, "Number of copies", { min: 1, max: 50 })

  const existing = await db.book.findUnique({ where: { isbn } })
  if (existing) throw new HttpError(409, `A book with ISBN ${isbn} already exists in the catalogue`)
  if (subjectId) {
    const s = await db.subject.findUnique({ where: { id: subjectId } })
    if (!s) throw new HttpError(422, "Selected subject does not exist")
  }

  const book = await db.book.create({
    data: {
      title, author, isbn, publisher, edition, description, categoryId, subjectId, departmentId, shelfLocation,
    },
  })
  await db.book.update({ where: { id: book.id }, data: { searchText: await computeSearchText(book.id) } })
  const accessionBase = await db.bookCopy.count()
  const copyData = Array.from({ length: copies }, (_, i) => ({
    bookId: book.id,
    accessionNumber: `CS-${accessionBase + 1001 + i}`,
  }))
  await db.bookCopy.createMany({ data: copyData })
  await audit(userId, "BOOK_CREATE", `Added "${title}" with ${copies} copy(ies)`)
  return ok({ book }, 201)
}

export async function updateBook(id: string, req: Request, userId: string) {
  const body = await parseBody(req)
  const book = await db.book.findUnique({ where: { id } })
  if (!book) throw new HttpError(404, "Book not found")
  const data: Record<string, unknown> = {}
  const strFields: [string, number][] = [["title", 160], ["author", 120], ["publisher", 120], ["shelfLocation", 40], ["edition", 40]]
  for (const [f, max] of strFields) {
    if (typeof body[f] === "string" && body[f]) data[f] = (body[f] as string).slice(0, max)
  }
  if (typeof body.description === "string" && body.description.trim().length >= 10) data.description = body.description.trim()
  for (const f of ["categoryId", "subjectId", "departmentId"]) {
    if (f in body) data[f] = body[f] ? (body[f] as string) : null
  }
  const updated = await db.book.update({ where: { id }, data })
  await db.book.update({ where: { id }, data: { searchText: await computeSearchText(id) } })
  await audit(userId, "BOOK_UPDATE", `Updated "${updated.title}"`)
  return ok({ book: updated })
}

export async function deleteBook(id: string, userId: string) {
  const book = await db.book.findUnique({
    where: { id },
    include: { borrowings: { where: { status: "ACTIVE" } } },
  })
  if (!book) throw new HttpError(404, "Book not found")
  if (book.borrowings.length > 0) {
    throw new HttpError(409, `Cannot remove "${book.title}" — ${book.borrowings.length} copy/copies are currently issued to students.`)
  }
  await db.book.delete({ where: { id } })
  await audit(userId, "BOOK_DELETE", `Removed "${book.title}" (${book.isbn})`)
  return ok({ success: true })
}

export async function listCopies(bookId: string) {
  const book = await db.book.findUnique({ where: { id: bookId } })
  if (!book) throw new HttpError(404, "Book not found")
  const copies = await db.bookCopy.findMany({
    where: { bookId },
    orderBy: { accessionNumber: "asc" },
    include: { borrowings: { where: { status: "ACTIVE" }, include: { user: { select: { name: true, loginId: true } } } } },
  })
  return ok({ book: { id: book.id, title: book.title }, copies })
}

export async function addCopies(req: Request, userId: string) {
  const body = await parseBody(req)
  const bookId = requireString(body.bookId, "Book")
  const count = requireInt(body.count ?? 1, "Number of copies", { min: 1, max: 20 })
  const book = await db.book.findUnique({ where: { id: bookId } })
  if (!book) throw new HttpError(404, "Book not found")
  const base = await db.bookCopy.count()
  const data = Array.from({ length: count }, (_, i) => ({
    bookId,
    accessionNumber: `CS-${base + 1001 + i}`,
  }))
  const created = await db.bookCopy.createMany({ data })
  await audit(userId, "COPIES_ADD", `Added ${created.count} copy(ies) to "${book.title}"`)
  return ok({ added: created.count }, 201)
}

export async function updateCopy(id: string, req: Request, userId: string) {
  const body = await parseBody(req)
  const status = requireEnum(body.status, "Copy status", COPY_STATUSES)
  const conditionNote = typeof body.conditionNote === "string" ? body.conditionNote.slice(0, 200) : undefined
  const copy = await db.bookCopy.findUnique({ where: { id }, include: { book: true } })
  if (!copy) throw new HttpError(404, "Copy not found")
  const activeBorrowing = await db.borrowing.findFirst({ where: { copyId: id, status: "ACTIVE", returnDate: null } })
  if (activeBorrowing && status !== "ISSUED") {
    throw new HttpError(409, "This copy is currently issued. Record the return before changing its status.")
  }
  const updated = await db.bookCopy.update({ where: { id }, data: { status, conditionNote } })
  await audit(userId, "COPY_UPDATE", `Copy ${copy.accessionNumber} (${copy.book.title}) set to ${status}`)
  return ok({ copy: updated })
}

export async function deleteCopy(id: string, userId: string) {
  const copy = await db.bookCopy.findUnique({ where: { id }, include: { book: true } })
  if (!copy) throw new HttpError(404, "Copy not found")
  const activeBorrowing = await db.borrowing.findFirst({ where: { copyId: id, status: "ACTIVE" } })
  if (activeBorrowing) throw new HttpError(409, "This copy is issued to a student and cannot be removed.")
  const remaining = await db.bookCopy.count({ where: { bookId: copy.bookId } })
  if (remaining <= 1) throw new HttpError(409, "A book must keep at least one copy. Remove the whole title instead.")
  await db.bookCopy.delete({ where: { id } })
  await audit(userId, "COPY_DELETE", `Removed copy ${copy.accessionNumber} of "${copy.book.title}"`)
  return ok({ success: true })
}

/** Sync overdue copy availability helper used after returns. */
// notifyBookAvailable is handled inside circulation return flow.
