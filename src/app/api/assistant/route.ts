import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionUser, type SessionUser } from "@/server/auth"
import {
  KNOWLEDGE_MIN_PUBLISHED_AT,
  canonicalizeUrl,
  isSimilarHeadline,
} from "@/server/knowledge-sync"

export const dynamic = "force-dynamic"

// Sliding-window rate limiter (30 requests per minute per user/IP)
const rateBuckets = new Map<string, number[]>()
function checkRateLimit(key: string, max = 30, windowMs = 60_000): boolean {
  const now = Date.now()
  const list = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs)
  if (list.length >= max) {
    rateBuckets.set(key, list)
    return false
  }
  list.push(now)
  rateBuckets.set(key, list)
  return true
}

export type ConversationContext = {
  lastTopic?: string
  lastAuthor?: string
  lastSubjectCode?: string
  lastDepartmentCode?: string
  lastSemester?: number
  lastNewsCategory?: string
  lastIntent?: "books" | "resources" | "papers" | "projects" | "news" | "mixed"
}

export type NewsCardData = {
  id: string
  title: string
  summary: string
  category: string
  sourceName: string
  sourceUrl: string
  publishedAt: string
}

export type BookCardData = {
  id: string
  title: string
  author: string
  coverImage: string | null
  departmentCode: string | null
  subjectCode: string | null
  subjectName: string | null
  availableCopies: number
  totalCopies: number
}

export type ResourceCardData = {
  id: string
  title: string
  type: string
  subjectCode: string | null
  subjectName: string | null
  semester: number
  scheme: string | null
  link: string
  isSample: boolean
}

export type PaperCardData = {
  id: string
  title: string
  type: string
  subjectCode: string | null
  subjectName: string | null
  semester: number
  year: number | null
  link: string
  isSample: boolean
}

export type ProjectCardData = {
  id: string
  title: string
  summary: string
  academicYear: string
  sourceUrl: string
  sourceLabel: string
}

const ORDINAL_SEMESTERS: Record<string, number> = {
  first: 1, "1st": 1, "1": 1, i: 1,
  second: 2, "2nd": 2, "2": 2, ii: 2,
  third: 3, "3rd": 3, "3": 3, iii: 3,
  fourth: 4, "4th": 4, "4": 4, iv: 4,
  fifth: 5, "5th": 5, "5": 5, v: 5,
  sixth: 6, "6th": 6, "6": 6, vi: 6,
  seventh: 7, "7th": 7, "7": 7, vii: 7,
  eighth: 8, "8th": 8, "8": 8, viii: 8,
}

const DEPT_ALIASES: [RegExp, string][] = [
  [/\b(aiml|ai\s*&\s*ml|ai\s+and\s+ml)\b/i, "AIML"],
  [/\b(cse|computer\s+science)\b/i, "CSE"],
  [/\b(ise|information\s+science)\b/i, "ISE"],
  [/\b(ece|electronics)\b/i, "ECE"],
  [/\bME\b/, "ME"],
  [/\bmechanical(?:\s+engineering)?\b/i, "ME"],
  [/\b(mca|master\s+of\s+computer\s+applications)\b/i, "MCA"],
  [/\b(ash|first\s+year|applied\s+sciences)\b/i, "ASH"],
]

const SUBJECT_ABBR: Record<string, string> = {
  os: "operating systems",
  dbms: "database management",
  cn: "computer networks",
  dsa: "data structures",
  ddco: "digital design and computer organization",
  oops: "object oriented programming",
  oop: "object oriented programming",
  toc: "theory of computation",
  ml: "machine learning",
  ai: "artificial intelligence",
}

const STOP_WORDS = new Set([
  "find", "show", "me", "give", "get", "search", "for", "on", "in", "of", "the", "a", "an",
  "book", "books", "textbook", "textbooks", "only", "using", "its", "exact", "title", "by",
  "author", "subject", "code", "notes", "note", "syllabus", "formula", "sheet", "sheets",
  "question", "paper", "papers", "pyq", "previous", "year", "project", "projects", "resources",
  "resource", "related", "to", "particular", "topic", "do", "we", "have", "any", "are", "there",
  "is", "where", "can", "i", "current", "semester", "sem", "please", "tell", "about", "what",
  "which", "with", "from", "department", "dept", "branch", "and",
])

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function fmtDateOnly(d: Date): string {
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
}

type ParsedQuery = {
  raw: string
  subjectCode?: string
  departmentCode?: string
  semester?: number
  authorPhrase?: string
  newsCategory?: string
  topicPhrase: string
  tokens: string[]
  intent: "policy" | "personal" | "books" | "resources" | "papers" | "projects" | "news" | "mixed"
  isRefinementOnly: boolean
}

function parseUserQuery(raw: string, prev?: ConversationContext, session?: SessionUser | null): ParsedQuery {
  const trimmed = raw.trim()
  const lower = trimmed.toLowerCase()

  // Extract subject code like BCS302, 21CS51, BMATS101
  const codeMatch = trimmed.match(/\b([A-Za-z]{2,5}\d{3}[A-Za-z]?|\d{2}[A-Za-z]{2,4}\d{2,3})\b/)
  const subjectCode = codeMatch ? codeMatch[1].toUpperCase() : undefined

  // Extract department
  let departmentCode: string | undefined
  for (const [rx, code] of DEPT_ALIASES) {
    if (rx.test(trimmed)) {
      departmentCode = code
      break
    }
  }

  // Extract semester ("third semester", "3rd sem", "sem 3", "semester 3")
  let semester: number | undefined
  const semMatch =
    lower.match(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|1st|2nd|3rd|4th|5th|6th|7th|8th)[\s-]+(?:sem|semester)\b/) ||
    lower.match(/\b(?:sem|semester)[\s-]+([1-8]|i{1,3}|iv|vi{0,3})\b/)
  if (semMatch) {
    semester = ORDINAL_SEMESTERS[semMatch[1]]
  } else if (/\bmy\s+(?:current\s+)?semester\b/i.test(lower) && session?.semester) {
    semester = session.semester
    if (!departmentCode && session.departmentCode) {
      departmentCode = session.departmentCode
    }
  }

  // Extract explicit author query ("books by <author>" or "author <author>")
  let authorPhrase: string | undefined
  const authorMatch = trimmed.match(/\b(?:by|author)\s+([a-zA-Z][a-zA-Z.\s]{2,45})$/i)
  if (authorMatch) {
    authorPhrase = normalizeText(authorMatch[1])
  }

  // Intent detection
  const isPersonal =
    /\b(my\s+(?:due|return|borrowed|book|books|loan|loans|reservation|reservations)|when\s+must\s+i\s+return|next\s+return\s+date|current\s+reservations)\b/i.test(lower)
  const isPolicy =
    !isPersonal &&
    /\b(how\s+many\s+books|borrow\s*limit|holiday|fine|overdue|renew|renewal|lost|damaged|timing|timings|hours|open|library\s+rule)\b/i.test(lower)
  const wantsPapers = /\b(paper|papers|pyq|question\s+paper|model\s+paper)\b/i.test(lower)
  const wantsResources = /\b(notes|note|syllabus|formula|revision|digital\s+library|material|materials)\b/i.test(lower)
  const wantsProjects = /\b(project|projects|archive)\b/i.test(lower)
  const wantsBooks = /\b(book|books|textbook|textbooks|author)\b/i.test(lower)
  const wantsNews =
    /\b(news|headlines?|briefing|current\s+affairs|insights|what'?s\s+happening|latest\s+(?:from\s+india|environmental|developments?))\b/i.test(lower)

  let newsCategory: string | undefined
  if (/\b(national|india|indian)\b/i.test(lower)) newsCategory = "National"
  else if (/\b(international|world|global)\b/i.test(lower)) newsCategory = "International"
  else if (/\b(science|technology|tech)\b/i.test(lower)) newsCategory = "Science & Technology"
  else if (/\b(education|scholarship|university|exam)\b/i.test(lower)) newsCategory = "Education"
  else if (/\b(environment|environmental|climate|sustainability|renewable)\b/i.test(lower)) newsCategory = "Environment & Innovation"

  let intent: ParsedQuery["intent"] = "mixed"
  if (isPersonal) intent = "personal"
  else if (isPolicy) intent = "policy"
  else if (wantsNews || (prev?.lastIntent === "news" && newsCategory && !wantsBooks && !wantsPapers && !wantsResources)) intent = "news"
  else if (wantsPapers && !wantsBooks && !wantsResources) intent = "papers"
  else if (wantsResources && !wantsBooks && !wantsPapers) intent = "resources"
  else if (wantsProjects && !wantsBooks) intent = "projects"
  else if (wantsBooks) intent = "books"

  // Build cleaned topic phrase (strip department/semester/stop-words, expand verified abbreviations)
  let cleaned = trimmed
  if (codeMatch) cleaned = cleaned.replace(codeMatch[0], " ")
  if (semMatch) cleaned = cleaned.replace(semMatch[0], " ")
  for (const [rx] of DEPT_ALIASES) {
    cleaned = cleaned.replace(rx, " ")
  }
  const rawTokens = normalizeText(cleaned)
    .split(" ")
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))

  const expandedTokens: string[] = []
  for (const t of rawTokens) {
    if (SUBJECT_ABBR[t]) {
      expandedTokens.push(...SUBJECT_ABBR[t].split(" ").filter((x) => !STOP_WORDS.has(x)))
    } else {
      expandedTokens.push(t)
    }
  }
  const uniqueTokens = [...new Set(expandedTokens)]
  let topicPhrase = uniqueTokens.join(" ")

  // Check if this turn is a follow-up refinement ("Only for AIML, third semester")
  const isRefinementOnly =
    !isPersonal &&
    !isPolicy &&
    uniqueTokens.length === 0 &&
    !subjectCode &&
    !authorPhrase &&
    Boolean(departmentCode || semester) &&
    Boolean(prev?.lastTopic || prev?.lastSubjectCode || prev?.lastAuthor)

  if (isRefinementOnly && prev) {
    topicPhrase = prev.lastTopic ?? ""
    if (!departmentCode) departmentCode = prev.lastDepartmentCode
    if (!semester) semester = prev.lastSemester
    if (!authorPhrase) authorPhrase = prev.lastAuthor
    if (intent === "mixed" && prev.lastIntent) intent = prev.lastIntent
  }

  return {
    raw: trimmed,
    subjectCode: subjectCode ?? (isRefinementOnly ? prev?.lastSubjectCode : undefined),
    departmentCode,
    semester,
    authorPhrase,
    newsCategory: newsCategory ?? (intent === "news" ? prev?.lastNewsCategory : undefined),
    topicPhrase,
    tokens: topicPhrase ? topicPhrase.split(" ").filter(Boolean) : [],
    intent,
    isRefinementOnly,
  }
}

async function searchStoredNews(category?: string): Promise<NewsCardData[]> {
  const where: Record<string, unknown> = {
    verified: true,
    publishedAt: { gte: KNOWLEDGE_MIN_PUBLISHED_AT },
  }
  if (category) where.category = category

  const rows = await db.knowledgeArticle.findMany({
    where,
    orderBy: [{ publishedAt: "desc" }, { isBriefing: "desc" }],
    take: 40,
  })

  const unique: NewsCardData[] = []
  const seenUrls = new Set<string>()
  for (const r of rows) {
    const cUrl = r.canonicalUrl || canonicalizeUrl(r.sourceUrl)
    if (seenUrls.has(cUrl)) continue
    if (unique.some((u) => isSimilarHeadline(r.title, u.title, r.summary, u.summary))) continue
    seenUrls.add(cUrl)
    unique.push({
      id: r.id,
      title: r.title,
      summary: r.summary,
      category: r.category,
      sourceName: r.sourceName,
      sourceUrl: r.sourceUrl,
      publishedAt: r.publishedAt.toISOString(),
    })
    if (unique.length >= 4) break
  }
  return unique
}

async function searchCatalogue(parsed: ParsedQuery) {
  const dept = parsed.departmentCode
    ? await db.department.findFirst({ where: { code: parsed.departmentCode } })
    : null

  // Shared department filter matching books.ts mappedDepartmentWhere
  const deptFilter = dept
    ? {
        OR: [
          { departmentId: dept.id },
          { subject: { is: { departmentId: dept.id } } },
          { subject: { is: { alsoOfferedTo: { contains: dept.code } } } },
        ],
      }
    : null

  const bookWhere: Record<string, unknown> = { catalogueHidden: false }
  const bookAnd: Record<string, unknown>[] = []
  if (deptFilter) bookAnd.push(deptFilter)
  if (parsed.semester) {
    bookAnd.push({ subject: { is: { semester: parsed.semester } } })
  }
  if (bookAnd.length > 0) bookWhere.AND = bookAnd

  // Fetch scoped books once (catalogue is 85 public books — fast & exact in-memory scoring!)
  const allBooks = await db.book.findMany({
    where: bookWhere,
    include: {
      department: { select: { code: true } },
      subject: { select: { code: true, name: true, semester: true } },
      copies: { select: { status: true } },
    },
  })

  const scoredBooks: { tier: number; score: number; book: (typeof allBooks)[number] }[] = []
  const topicNorm = parsed.topicPhrase
  const codeNorm = parsed.subjectCode ? normalizeText(parsed.subjectCode) : null

  for (const b of allBooks) {
    const titleNorm = normalizeText(b.title)
    const authorNorm = normalizeText(b.author)
    const subjNameNorm = b.subject ? normalizeText(b.subject.name) : ""
    const subjCodeNorm = b.subject?.code ? normalizeText(b.subject.code) : ""
    const fullText = `${titleNorm} ${authorNorm} ${subjNameNorm} ${subjCodeNorm}`

    // Tier 1: Exact title or exact subject code
    if (
      (topicNorm && titleNorm === topicNorm) ||
      (codeNorm && subjCodeNorm === codeNorm)
    ) {
      scoredBooks.push({ tier: 1, score: 100, book: b })
      continue
    }

    // Tier 2: Exact / strong author match
    if (parsed.authorPhrase) {
      const aTokens = parsed.authorPhrase.split(" ").filter(Boolean)
      if (authorNorm === parsed.authorPhrase || (aTokens.length > 0 && aTokens.every((t) => authorNorm.includes(t)))) {
        scoredBooks.push({ tier: 2, score: 90, book: b })
        continue
      }
    }

    // Tier 3: Exact subject name match
    if (topicNorm && subjNameNorm && subjNameNorm === topicNorm) {
      scoredBooks.push({ tier: 3, score: 80, book: b })
      continue
    }

    // Tier 4: All significant query tokens present in title/author/subject
    if (parsed.tokens.length > 0 && parsed.tokens.every((t) => fullText.includes(t))) {
      const inTitleOrSubj = parsed.tokens.every((t) => `${titleNorm} ${subjNameNorm}`.includes(t))
      scoredBooks.push({ tier: 4, score: inTitleOrSubj ? 70 : 60, book: b })
      continue
    }

    // No topic tokens, only dept/semester filter (e.g. "Find books for my current semester")
    if (parsed.tokens.length === 0 && !codeNorm && !parsed.authorPhrase && (dept || parsed.semester)) {
      scoredBooks.push({ tier: 4, score: 65, book: b })
      continue
    }

    // Tier 5: Partial keyword overlap (related/approximate only)
    if (parsed.tokens.length > 1) {
      const matchedCount = parsed.tokens.filter((t) => fullText.includes(t)).length
      if (matchedCount > 0) {
        scoredBooks.push({ tier: 5, score: matchedCount * 10, book: b })
      }
    }
  }

  scoredBooks.sort((a, b) => a.tier - b.tier || b.score - a.score || a.book.title.localeCompare(b.book.title))

  const exactMatches = scoredBooks.filter((s) => s.tier <= 4).slice(0, 6)
  const relatedMatches = exactMatches.length === 0 ? scoredBooks.filter((s) => s.tier === 5).slice(0, 5) : []

  const toBookCard = (b: (typeof allBooks)[number]): BookCardData => ({
    id: b.id,
    title: b.title,
    author: b.author,
    coverImage: b.coverImage,
    departmentCode: b.department?.code ?? null,
    subjectCode: b.subject?.code ?? null,
    subjectName: b.subject?.name ?? null,
    availableCopies: b.copies.filter((c) => c.status === "AVAILABLE").length,
    totalCopies: b.copies.length,
  })

  // Academic Resources (DigitalResource)
  let resources: ResourceCardData[] = []
  if (parsed.intent === "resources" || parsed.intent === "mixed" || parsed.subjectCode) {
    const drWhere: Record<string, unknown> = { status: "APPROVED" }
    const drAnd: Record<string, unknown>[] = []
    if (dept) {
      drAnd.push({
        OR: [
          { departmentId: dept.id },
          { subject: { is: { departmentId: dept.id } } },
          { subject: { is: { alsoOfferedTo: { contains: dept.code } } } },
        ],
      })
    }
    if (parsed.semester) drAnd.push({ semester: parsed.semester })
    if (codeNorm) drAnd.push({ subject: { is: { code: { equals: parsed.subjectCode } } } })
    if (drAnd.length > 0) drWhere.AND = drAnd

    const drRows = await db.digitalResource.findMany({
      where: drWhere,
      include: { subject: { select: { code: true, name: true, scheme: true } } },
    })

    const matchedDr = drRows.filter((r) => {
      if (codeNorm && r.subject?.code && normalizeText(r.subject.code) === codeNorm) return true
      if (parsed.tokens.length === 0) return Boolean(dept || parsed.semester)
      const hay = normalizeText(`${r.title} ${r.subject?.name ?? ""} ${r.subject?.code ?? ""} ${r.description}`)
      return parsed.tokens.every((t) => hay.includes(t))
    })

    resources = matchedDr.slice(0, 6).map((r) => ({
      id: r.id,
      title: r.title,
      type: r.type,
      subjectCode: r.subject?.code ?? null,
      subjectName: r.subject?.name ?? null,
      semester: r.semester,
      scheme: r.scheme ?? r.subject?.scheme ?? null,
      link: r.link,
      isSample: r.isSample,
    }))
  }

  // Question Papers
  let papers: PaperCardData[] = []
  if (parsed.intent === "papers" || parsed.subjectCode) {
    const qpWhere: Record<string, unknown> = {}
    const qpAnd: Record<string, unknown>[] = []
    if (dept) {
      qpAnd.push({
        OR: [
          { departmentId: dept.id },
          { subject: { is: { departmentId: dept.id } } },
          { subject: { is: { alsoOfferedTo: { contains: dept.code } } } },
        ],
      })
    }
    if (parsed.semester) qpAnd.push({ semester: parsed.semester })
    if (codeNorm) qpAnd.push({ subject: { is: { code: { equals: parsed.subjectCode } } } })
    if (qpAnd.length > 0) qpWhere.AND = qpAnd

    const qpRows = await db.questionPaper.findMany({
      where: qpWhere,
      include: { subject: { select: { code: true, name: true } } },
    })

    const matchedQp = qpRows.filter((p) => {
      if (codeNorm && p.subject?.code && normalizeText(p.subject.code) === codeNorm) return true
      if (parsed.tokens.length === 0) return Boolean(dept || parsed.semester || parsed.intent === "papers")
      const hay = normalizeText(`${p.title} ${p.subject?.name ?? ""} ${p.subject?.code ?? ""}`)
      return parsed.tokens.every((t) => hay.includes(t))
    })

    papers = matchedQp.slice(0, 6).map((p) => ({
      id: p.id,
      title: p.title,
      type: p.paperType,
      subjectCode: p.subject?.code ?? null,
      subjectName: p.subject?.name ?? null,
      semester: p.semester,
      year: p.year,
      link: p.link,
      isSample: p.isSample,
    }))
  }

  // Project Archive
  let projects: ProjectCardData[] = []
  if (parsed.intent === "projects") {
    const prRows = await db.archiveProject.findMany({
      orderBy: { sortOrder: "asc" },
      take: 50,
    })
    const matchedPr = prRows.filter((p) => {
      if (parsed.tokens.length === 0) return true
      const hay = normalizeText(`${p.title} ${p.summary} ${p.technologies}`)
      return parsed.tokens.every((t) => hay.includes(t))
    })
    projects = matchedPr.slice(0, 5).map((p) => ({
      id: p.id,
      title: p.title,
      summary: p.summary,
      academicYear: p.academicYear,
      sourceUrl: p.sourceUrl,
      sourceLabel: p.sourceLabel,
    }))
  }

  return {
    books: exactMatches.map((s) => toBookCard(s.book)),
    relatedBooks: relatedMatches.map((s) => toBookCard(s.book)),
    resources,
    papers,
    projects,
  }
}

async function gatherStudentAndPolicy(session: SessionUser | null) {
  const [settings, myLoans, myReservations] = await Promise.all([
    db.librarySettings.findUnique({ where: { id: "settings" } }),
    session
      ? db.borrowing.findMany({
          where: { userId: session.id, status: "ACTIVE", returnDate: null },
          include: { book: { select: { title: true, author: true } } },
          orderBy: { dueDate: "asc" },
        })
      : Promise.resolve([]),
    session
      ? db.reservation.findMany({
          where: { userId: session.id, status: { in: ["PENDING", "APPROVED", "READY"] } },
          include: { book: { select: { title: true } } },
          orderBy: { requestedAt: "desc" },
        })
      : Promise.resolve([]),
  ])
  return { settings, myLoans, myReservations }
}

function buildGroundedReply(
  parsed: ParsedQuery,
  session: SessionUser | null,
  sp: Awaited<ReturnType<typeof gatherStudentAndPolicy>>,
  cat: Awaited<ReturnType<typeof searchCatalogue>> & { news: NewsCardData[] },
): { reply: string; exactMatch: boolean; followUps: string[] } {
  const s = sp.settings
  const notConfigured = "Not yet configured – please contact the librarian."
  const q = parsed.raw.toLowerCase().trim()

  if (/^(hi|hello|hey|namaste|good morning|good afternoon|good evening|yo)\b/.test(q) && q.split(/\s+/).length <= 5) {
    return {
      reply: "Hello! I'm CampusShelf Assistant. Ask me about books, subject codes, VTU question papers, Digital Library notes, library rules, or today's news.",
      exactMatch: true,
      followUps: ["What can I find in CampusShelf?", "Show me the latest national news.", "How many books can I borrow?"],
    }
  }

  if (/^(thanks|thank you|thx)\b/.test(q) && q.split(/\s+/).length <= 5) {
    return {
      reply: "You're welcome! Let me know if you need help finding another book, question paper, or library policy.",
      exactMatch: true,
      followUps: ["What can I find in CampusShelf?", "Show me the latest national news."],
    }
  }

  if (q.includes("what can i find in campusshelf") || q.includes("what is campusshelf") || q === "help") {
    return {
      reply:
        "In CampusShelf you can search physical library books and read previews online (Explore Books), browse VTU syllabi, notes, and formula sheets (Digital Library), access Model & Previous Year Question Papers, explore student projects (Project Archive), and read daily verified headlines in News & Insights.",
      exactMatch: true,
      followUps: [
        "How can I borrow or reserve a book?",
        "Where can I find VTU question papers?",
        "Explain how the Library Guide works.",
      ],
    }
  }

  if (q.includes("library guide")) {
    return {
      reply:
        "The Library Guide tab inside the Student Portal explains CampusShelf's live borrowing limits, holiday borrowing rules, overdue fine calculation, renewal and reservation deadlines, library conduct, digital resource rules, and opening hours (Monday–Saturday, 9:00 AM–5:00 PM). All policy values sync directly from the Admin settings.",
      exactMatch: true,
      followUps: ["How many books can I borrow?", "What is the holiday borrowing rule?", "How is the fine calculated?"],
    }
  }

  if (q.includes("how can i borrow") || q.includes("reserve a book") || q.includes("how to borrow")) {
    const limit = s ? `${s.borrowLimit} books for ${s.loanDays} days` : "the configured borrowing limit"
    const hold = s ? `${s.reservationHoldDays} days` : "the configured hold period"
    return {
      reply:
        `To borrow or reserve a book: sign in as a student, open Explore Books, select a book, and click Reserve Book on its details page. Once confirmed by the librarian, collect it from the circulation desk within ${hold}. Standard borrowing allows ${limit}.`,
      exactMatch: true,
      followUps: ["How many books can I borrow?", "How is the fine calculated?", "Show my current reservations."],
    }
  }

  if (parsed.intent === "policy") {
    if (q.includes("holiday")) {
      const limit =
        s?.holidayBorrowLimit !== null && s?.holidayBorrowLimit !== undefined
          ? `${s.holidayBorrowLimit} additional book(s)`
          : notConfigured
      const rule = s?.holidayReturnRule?.trim() ? s.holidayReturnRule : notConfigured
      return {
        reply: `Holiday Borrowing Rules:\n• Additional books allowed: ${limit}\n• Return deadline / rule: ${rule}`,
        exactMatch: true,
        followUps: ["How many books can I borrow?", "How is the fine calculated?"],
      }
    }
    if (q.includes("fine") || q.includes("late") || q.includes("overdue")) {
      const perDay = s ? `₹${s.finePerDay} per day` : notConfigured
      const maxFine = s?.maxFine !== null && s?.maxFine !== undefined ? `₹${s.maxFine}` : "Not configured (contact the librarian)"
      return {
        reply: `Fine Policy:\n• Overdue fine: ${perDay} starting the day after the due date.\n• Maximum fine: ${maxFine}.\n• Overdue loans cannot be renewed until returned at the circulation desk.`,
        exactMatch: true,
        followUps: ["When must I return my borrowed book?", "How many books can I borrow?"],
      }
    }
    if (q.includes("renew")) {
      return {
        reply: s
          ? `You may renew a borrowed book up to ${s.maxRenewals} time(s) from My Borrowed Books, provided it is not overdue and has no pending reservations.`
          : "Renewal rules are unavailable. Please contact the librarian.",
        exactMatch: true,
        followUps: ["When must I return my borrowed book?"],
      }
    }
    if (q.includes("timing") || q.includes("hours") || q.includes("open")) {
      return {
        reply: `Library Timings:\n${s?.openingHours?.trim() ? s.openingHours : notConfigured}`,
        exactMatch: true,
        followUps: ["How many books can I borrow?"],
      }
    }
    if (q.includes("lost") || q.includes("damage")) {
      return {
        reply: "Please report lost or damaged books immediately at the Central Library Help Desk so daily overdue fines stop accruing. The librarian will advise on replacement.",
        exactMatch: true,
        followUps: ["How is the fine calculated?"],
      }
    }
    return {
      reply: s
        ? `Book Borrowing Rules:\n• Regular limit: ${s.borrowLimit} books at a time\n• Loan period: ${s.loanDays} days\n• Max renewals: ${s.maxRenewals} per loan\n• Active reservation limit: ${s.reservationLimit} (held ${s.reservationHoldDays} days once ready).`
        : "Borrowing rules are unavailable. Please contact the librarian.",
      exactMatch: true,
      followUps: ["What is the holiday borrowing rule?", "How is the fine calculated?"],
    }
  }

  if (parsed.intent === "personal") {
    if (!session) {
      return {
        reply: "Please sign in to your CampusShelf account so I can check your personal borrowed books, return dates, and reservations.",
        exactMatch: true,
        followUps: ["How many books can I borrow?", "Find books for my current semester."],
      }
    }
    const parts: string[] = []
    if (sp.myLoans.length === 0) {
      parts.push("You currently have no active borrowed books.")
    } else {
      const next = sp.myLoans[0]
      parts.push(
        `Your next return date is ${fmtDateOnly(next.dueDate)} for "${next.book.title}".\n` +
          (sp.myLoans.length > 1
            ? "\nAll active loans:\n" + sp.myLoans.map((l) => `• ${l.book.title} — due ${fmtDateOnly(l.dueDate)}`).join("\n")
            : ""),
      )
    }
    if (sp.myReservations.length > 0) {
      parts.push(
        "Your current reservations:\n" +
          sp.myReservations.map((r) => `• ${r.book.title} (${r.status})`).join("\n"),
      )
    } else if (q.includes("reservation")) {
      parts.push("You currently have no active reservations.")
    }
    return {
      reply: parts.join("\n\n"),
      exactMatch: true,
      followUps: ["How is the fine calculated?", "Find books for my current semester."],
    }
  }

  if (parsed.intent === "news") {
    if (cat.news.length > 0) {
      const catLabel = parsed.newsCategory ? `${parsed.newsCategory} ` : ""
      return {
        reply: `Here are the latest verified ${catLabel}headlines from News & Insights:`,
        exactMatch: true,
        followUps: [
          "Any important international news today?",
          "What's happening in science and technology?",
          "Give me today's education news.",
        ],
      }
    }
    return {
      reply: parsed.newsCategory
        ? `Current ${parsed.newsCategory} news is temporarily unavailable in News & Insights.`
        : "Current news is temporarily unavailable in News & Insights.",
      exactMatch: false,
      followUps: ["How many books can I borrow?", "Find subject code BCS302"],
    }
  }

  // Catalogue / Academic Resources response
  const totalExact = cat.books.length + cat.resources.length + cat.papers.length + cat.projects.length
  const scopeParts: string[] = []
  if (parsed.subjectCode) scopeParts.push(`subject ${parsed.subjectCode}`)
  if (parsed.departmentCode) scopeParts.push(`department ${parsed.departmentCode}`)
  if (parsed.semester) scopeParts.push(`semester ${parsed.semester}`)
  const scopeLabel = scopeParts.length > 0 ? ` (${scopeParts.join(", ")})` : ""

  if (totalExact > 0) {
    const counts: string[] = []
    if (cat.books.length) counts.push(`${cat.books.length} book${cat.books.length === 1 ? "" : "s"}`)
    if (cat.resources.length) counts.push(`${cat.resources.length} digital resource${cat.resources.length === 1 ? "" : "s"}`)
    if (cat.papers.length) counts.push(`${cat.papers.length} question paper${cat.papers.length === 1 ? "" : "s"}`)
    if (cat.projects.length) counts.push(`${cat.projects.length} project${cat.projects.length === 1 ? "" : "s"}`)

    return {
      reply: `I found ${counts.join(", ")} matching your request${scopeLabel}:`,
      exactMatch: true,
      followUps:
        !parsed.departmentCode && cat.books.length > 0
          ? ["Only for AIML, third semester", "Only for CSE"]
          : ["Where can I find previous-year papers?", "How many books can I borrow?"],
    }
  }

  if (cat.relatedBooks.length > 0) {
    return {
      reply: `I couldn't find an exact match in the CampusShelf catalogue${scopeLabel}. Here are the closest related books:`,
      exactMatch: false,
      followUps: ["Find books for my current semester.", "Where can I find previous-year papers?"],
    }
  }

  return {
    reply: `I couldn't find an exact match in the CampusShelf catalogue${scopeLabel}. Try searching with a subject code (e.g. BCS302), author name, or browse Explore Books / Digital Library, or contact the librarian for assistance.`,
    exactMatch: false,
    followUps: ["Find subject code BCS302", "Where can I find third-semester question papers?"],
  }
}

async function callAiModel(
  question: string,
  session: SessionUser | null,
  sp: Awaited<ReturnType<typeof gatherStudentAndPolicy>>,
  cat: Awaited<ReturnType<typeof searchCatalogue>> & { news: NewsCardData[] },
  exactMatch: boolean,
): Promise<{ reply: string; provider: "gemini" | "openai" } | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim()
  const openaiKey = process.env.OPENAI_API_KEY?.trim()
  if (!geminiKey && !openaiKey) return null

  const contextPayload = {
    loggedInUser: session
      ? { name: session.name, role: session.role, department: session.departmentCode, semester: session.semester }
      : null,
    exactMatchFound: exactMatch,
    libraryPolicies: sp.settings,
    myActiveLoans: sp.myLoans.map((l) => ({ title: l.book.title, dueDate: fmtDateOnly(l.dueDate) })),
    myActiveReservations: sp.myReservations.map((r) => ({ title: r.book.title, status: r.status })),
    exactBooks: cat.books,
    relatedBooks: cat.relatedBooks,
    digitalResources: cat.resources,
    questionPapers: cat.papers,
    projects: cat.projects,
    newsArticles: cat.news,
  }

  const systemPrompt =
    "You are CampusShelf Assistant. Write a concise, friendly 1-3 sentence response grounded ONLY in the JSON context. " +
    "The UI renders clickable cards for exactBooks, relatedBooks, digitalResources, questionPapers, and projects automatically, so do not invent URLs or extra books. " +
    "If exactMatchFound is false and relatedBooks is non-empty, start with: \"I couldn't find an exact match in the CampusShelf catalogue.\" " +
    "If information is unavailable, tell the student to contact the librarian.\n\n" +
    `CONTEXT:\n${JSON.stringify(contextPayload)}`

  if (geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: question }] }],
            generationConfig: { temperature: 0.2, maxOutputTokens: 300 },
          }),
        },
      )
      if (res.ok) {
        const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
        if (text) return { reply: text, provider: "gemini" }
      }
    } catch {
      // fall through
    }
  }

  if (openaiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiKey}` },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          temperature: 0.2,
          max_tokens: 300,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: question },
          ],
        }),
      })
      if (res.ok) {
        const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
        const text = data.choices?.[0]?.message?.content?.trim()
        if (text) return { reply: text, provider: "openai" }
      }
    } catch {
      // fall through
    }
  }

  return null
}

export async function POST(req: Request) {
  const session = await getSessionUser()
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
  const rateKey = session ? `user:${session.id}` : `ip:${ip}`

  if (!checkRateLimit(rateKey)) {
    return NextResponse.json(
      { error: "Too many questions in a short time. Please wait a minute and try again." },
      { status: 429 },
    )
  }

  let body: { message?: unknown; context?: ConversationContext }
  try {
    body = (await req.json()) as { message?: unknown; context?: ConversationContext }
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 })
  }

  const question = typeof body.message === "string" ? body.message.trim() : ""
  if (question.length < 2 || question.length > 500) {
    return NextResponse.json({ error: "Please enter a question between 2 and 500 characters." }, { status: 422 })
  }

  const parsed = parseUserQuery(question, body.context, session)
  const sp = await gatherStudentAndPolicy(session)
  const cat =
    parsed.intent === "policy" || parsed.intent === "personal"
      ? { books: [], relatedBooks: [], resources: [], papers: [], projects: [], news: [] as NewsCardData[] }
      : parsed.intent === "news"
        ? {
            books: [],
            relatedBooks: [],
            resources: [],
            papers: [],
            projects: [],
            news: await searchStoredNews(parsed.newsCategory),
          }
        : { ...(await searchCatalogue(parsed)), news: [] as NewsCardData[] }

  const grounded = buildGroundedReply(parsed, session, sp, cat)
  const aiResult = await callAiModel(question, session, sp, cat, grounded.exactMatch)

  const nextContext: ConversationContext =
    parsed.intent === "policy" || parsed.intent === "personal"
      ? body.context ?? {}
      : {
          lastTopic: parsed.topicPhrase || body.context?.lastTopic,
          lastAuthor: parsed.authorPhrase || body.context?.lastAuthor,
          lastSubjectCode: parsed.subjectCode,
          lastDepartmentCode: parsed.departmentCode,
          lastSemester: parsed.semester,
          lastNewsCategory: parsed.newsCategory,
          lastIntent: parsed.intent,
        }

  return NextResponse.json({
    reply: aiResult?.reply ?? grounded.reply,
    mode: aiResult?.provider ?? "grounded-fallback",
    exactMatch: grounded.exactMatch,
    books: cat.books,
    relatedBooks: cat.relatedBooks,
    resources: cat.resources,
    papers: cat.papers,
    projects: cat.projects,
    news: cat.news,
    followUps: grounded.followUps,
    context: nextContext,
  })
}
