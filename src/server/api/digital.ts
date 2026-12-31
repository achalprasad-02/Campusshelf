import { db } from "@/lib/db"
import { requireRole, HttpError, type SessionUser } from "../auth"
import { audit, notify, availabilityOf, ok, parseBody, requireEnum, requireInt, requireString } from "../helpers"
import { RESOURCE_TYPES, RESOURCE_STATUSES, PROJECT_STATUSES, EXAM_TYPES, RESOURCE_TYPE_LABELS } from "../constants"

type Q = URLSearchParams

/* ================= DIGITAL RESOURCES ================= */

export async function listResources(q: Q, session: SessionUser | null) {
  const isStaff = !!session && session.role !== "STUDENT"
  const status = q.get("status") || undefined
  const departmentId = q.get("departmentId") || undefined
  const subjectId = q.get("subjectId") || undefined
  const type = q.get("type") || undefined
  const types = q.get("types")?.split(",").map((t) => t.trim()).filter(Boolean) ?? undefined
  const semester = q.get("semester") || undefined
  const moduleFilter = q.get("module") || undefined
  const query = q.get("query")?.trim().toLowerCase()
  /* catalogue mode may raise the page size (bounded) — a full shelf of ~1.5k
     verified records is a normal request for the Digital Library catalogue */
  const takeParam = parseInt(q.get("take") || "", 10)
  const take = Number.isFinite(takeParam) ? Math.min(Math.max(takeParam, 1), 5000) : 600

  const where: Record<string, unknown> = {}
  if (!isStaff) {
    where.status = "APPROVED"
  } else if (status && status !== "ALL") {
    where.status = status
  }
  if (departmentId) where.departmentId = departmentId
  if (subjectId) where.subjectId = subjectId
  if (types && types.length > 0) where.type = { in: types }
  else if (type && type !== "ALL") where.type = type
  if (semester) where.semester = parseInt(semester, 10) || undefined
  if (moduleFilter && moduleFilter !== "ALL") where.module = moduleFilter
  if (query) {
    where.OR = [
      { title: { contains: query } },
      { description: { contains: query } },
      { module: { contains: query } },
      /* subject-code search: e.g. typing "CS301" finds the subject's shelves */
      { subject: { is: { code: { contains: query.toUpperCase() } } } },
      { subject: { is: { name: { contains: query } } } },
    ]
  }
  const items = await db.digitalResource.findMany({
    where,
    include: {
      department: { select: { code: true, name: true } },
      subject: { select: { code: true, name: true, semester: true, scheme: true } },
      uploadedBy: { select: { name: true, role: true } },
      verifiedBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take,
  })
  /* subjectCode (official code for documents whose course has no Subject row
     yet, e.g. 2025-scheme courses) is a plain column and comes back with every
     record — the Digital Library maps such records to programmes through the
     curriculum catalogue */
  const res = ok({ items })
  res.headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate")
  return res
}

/* ================= SAVED RESOURCES (student bookmarks) ================= */

export async function listSavedResources(session: SessionUser) {
  const items = await db.savedResource.findMany({
    where: { userId: session.id },
    orderBy: { createdAt: "desc" },
    include: {
      resource: {
        include: {
          department: { select: { code: true, name: true } },
          subject: { select: { code: true, name: true, semester: true, scheme: true } },
          uploadedBy: { select: { name: true, role: true } },
          verifiedBy: { select: { name: true } },
        },
      },
    },
  })
  const res = ok({ items })
  res.headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate")
  return res
}

export async function toggleSavedResource(req: Request, session: SessionUser) {
  const body = await parseBody(req)
  const resourceId = requireString(body.resourceId, "Resource")
  const resource = await db.digitalResource.findUnique({ where: { id: resourceId } })
  if (!resource || resource.status !== "APPROVED") {
    throw new HttpError(404, "Resource not found")
  }
  const existing = await db.savedResource.findUnique({
    where: { userId_resourceId: { userId: session.id, resourceId } },
  })
  if (existing) {
    await db.savedResource.delete({ where: { id: existing.id } })
    return ok({ saved: false })
  }
  await db.savedResource.create({ data: { userId: session.id, resourceId } })
  return ok({ saved: true })
}

export async function createResource(req: Request, session: SessionUser) {
  const staff = await requireRole("LIBRARIAN", "ADMIN")
  const body = await parseBody(req)
  const title = requireString(body.title, "Title", { min: 3, max: 180 })
  const description = requireString(body.description, "Description", { min: 10, max: 800 })
  const type = requireEnum(body.type, "Resource type", RESOURCE_TYPES)
  const departmentId = requireString(body.departmentId, "Department")
  const semester = requireInt(body.semester, "Semester", { min: 1, max: 8 })
  const subjectId = typeof body.subjectId === "string" && body.subjectId ? body.subjectId : null
  const moduleLabel = typeof body.module === "string" && body.module.trim() ? body.module.trim().slice(0, 60) : null
  const link = requireString(body.link, "File link or URL", { min: 4, max: 500 })
  const status = requireEnum(body.status ?? "PENDING", "Status", ["PENDING", "APPROVED"])

  const dept = await db.department.findUnique({ where: { id: departmentId } })
  if (!dept) throw new HttpError(422, "Department not found")
  if (subjectId) {
    const s = await db.subject.findUnique({ where: { id: subjectId } })
    if (!s) throw new HttpError(422, "Subject not found")
  }
  const resource = await db.digitalResource.create({
    data: { title, description, type, departmentId, semester, subjectId, module: moduleLabel, link, uploadedById: staff.id, status },
    include: { department: true, subject: true },
  })
  if (status === "APPROVED") {
    await db.resourceReview.create({
      data: { resourceId: resource.id, reviewerId: staff.id, decision: "APPROVED", comment: "Published directly by librarian" },
    })
    await db.digitalResource.update({
      where: { id: resource.id },
      data: { verifiedById: staff.id, verifiedAt: new Date() },
    })
  }
  await audit(staff.id, "RESOURCE_UPLOAD", `Uploaded "${title}" (${type}, ${status})`)
  return ok({ resource }, 201)
}

export async function updateResource(id: string, req: Request, session: SessionUser) {
  const staff = await requireRole("LIBRARIAN", "ADMIN")
  const body = await parseBody(req)
  const resource = await db.digitalResource.findUnique({ where: { id }, include: { uploadedBy: true, subject: true } })
  if (!resource) throw new HttpError(404, "Resource not found")
  const data: Record<string, unknown> = {}
  if (typeof body.title === "string" && body.title.trim().length >= 3) data.title = body.title.trim()
  if (typeof body.description === "string" && body.description.trim().length >= 10) data.description = body.description.trim()
  if (typeof body.module === "string") data.module = body.module.trim() || null
  if (typeof body.link === "string" && body.link.trim().length >= 4) data.link = body.link.trim()

  if (typeof body.status === "string" && ["PENDING", "APPROVED", "REJECTED", "ARCHIVED"].includes(body.status) && body.status !== resource.status) {
    data.status = body.status
    if (["APPROVED", "REJECTED", "ARCHIVED"].includes(body.status)) {
      data.verifiedById = staff.id
      data.verifiedAt = new Date()
      data.reviewNote = typeof body.reviewNote === "string" ? body.reviewNote.slice(0, 300) : null
      await db.resourceReview.create({
        data: { resourceId: id, reviewerId: staff.id, decision: body.status, comment: typeof body.reviewNote === "string" ? body.reviewNote.slice(0, 300) : null },
      })
      if (resource.uploadedById !== staff.id) {
        await notify(
          resource.uploadedById,
          body.status === "APPROVED" ? "Resource approved" : body.status === "REJECTED" ? "Resource rejected" : "Resource archived",
          body.status === "APPROVED"
            ? `Your resource "${resource.title}" passed verification and is now visible to students.`
            : `Your resource "${resource.title}" was ${body.status.toLowerCase()} by the library.${typeof body.reviewNote === "string" && body.reviewNote ? ` Note: ${body.reviewNote}` : ""}`,
          body.status === "APPROVED" ? "SUCCESS" : "WARNING",
          `resdec:${id}:${Date.now()}`
        )
      }
      await audit(staff.id, `RESOURCE_${body.status}`, `${body.status} resource "${resource.title}"`)
    }
  }
  const updated = await db.digitalResource.update({ where: { id }, data })
  return ok({ resource: updated })
}

export async function deleteResource(id: string, session: SessionUser) {
  const staff = await requireRole("LIBRARIAN", "ADMIN")
  const resource = await db.digitalResource.findUnique({ where: { id } })
  if (!resource) throw new HttpError(404, "Resource not found")
  await db.digitalResource.delete({ where: { id } })
  await audit(staff.id, "RESOURCE_DELETE", `Deleted resource "${resource.title}"`)
  return ok({ success: true })
}

export async function viewResource(id: string) {
  await db.digitalResource.update({ where: { id }, data: { views: { increment: 1 } } }).catch(() => undefined)
  return ok({ success: true })
}

/* ================= QUESTION PAPERS ================= */

// subject-code normalisation for lookup: uppercase, no spaces/hyphens/slashes
const normCode = (v: string) => v.toUpperCase().replace(/[\s\-\/]/g, "")

/**
 * Resolve a typed subject code (possibly a legacy spelling such as BPWKS206, or
 * lowercase / spaced input such as "bcs 303") to official Subject records.
 * Matching is done on normalised codes AND each subject's registered aliases —
 * never on the display name.
 */
async function resolveSubjectIdsByCode(input: string): Promise<string[]> {
  const target = normCode(input)
  if (!target) return []
  const subjects = await db.subject.findMany({ select: { id: true, code: true, codeAliases: true } })
  const hits: string[] = []
  for (const s of subjects) {
    const candidates = [s.code ?? "", ...(s.codeAliases ?? "").split(",")]
      .map((c) => c.trim())
      .filter(Boolean)
    if (candidates.some((c) => normCode(c) === target) && !hits.includes(s.id)) hits.push(s.id)
  }
  return hits
}

export async function listQuestionPapers(q: Q) {
  const departmentId = q.get("departmentId") || undefined
  const subjectId = q.get("subjectId") || undefined
  const subjectCode = q.get("subjectCode")?.trim()
  const year = q.get("year") || undefined
  const scheme = q.get("scheme") || undefined
  const examType = q.get("examType") || undefined
  const semester = q.get("semester") || undefined
  const source = q.get("source") || undefined
  const examSession = q.get("session") || undefined
  const where: Record<string, unknown> = {}
  if (subjectId) {
    where.subjectId = subjectId
  } else if (subjectCode) {
    // code search resolves legacy aliases (BPWKS206 -> BPWSK206) on the server side too
    const ids = await resolveSubjectIdsByCode(subjectCode)
    where.subjectId = { in: ids }
    if (ids.length === 0) return ok({ items: [], codeResolved: false })
  } else if (departmentId) {
    // programme browsing must include common subjects: a department lists papers of the
    // subjects it owns PLUS every shared course officially offered to it (alsoOfferedTo
    // holds comma-separated department codes). Filing a shared subject only under its
    // owner department is what previously made common-subject papers unreachable.
    const dept = await db.department.findUnique({ where: { id: departmentId } })
    if (!dept) throw new HttpError(404, "Department not found")
    const applicable = await db.subject.findMany({
      where: { OR: [{ departmentId }, { alsoOfferedTo: { contains: dept.code } }] },
      select: { id: true },
    })
    where.subjectId = { in: applicable.map((s) => s.id) }
  }
  if (year) where.year = parseInt(year, 10) || undefined
  if (scheme && scheme !== "ALL") where.scheme = scheme
  if (examType && examType !== "ALL") where.examType = examType
  if (semester) where.semester = parseInt(semester, 10) || undefined
  if (source && source !== "ALL") where.source = source
  if (examSession && examSession !== "ALL") where.examSession = examSession
  const items = await db.questionPaper.findMany({
    where,
    include: {
      subject: { select: { code: true, name: true, alsoOfferedTo: true } },
      department: { select: { code: true, name: true } },
    },
    orderBy: [{ year: "desc" }, { title: "asc" }],
    take: 500,
  })
  const res = ok({ items })
  res.headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate")
  return res
}

export async function questionPaperAnalysis(q: Q) {
  const subjectId = requireString(q.get("subjectId") || "", "Subject")
  const papers = await db.questionPaper.findMany({
    where: { subjectId },
    orderBy: { year: "asc" },
  })
  if (papers.length === 0) {
    const res = ok({ subject: null, papers: [], topicFrequency: [], yearCoverage: [], disclaimer: "Historical analysis of past papers only — this is NOT a prediction of future examinations." })
    res.headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate")
    return res
  }
  const subject = await db.subject.findUnique({ where: { id: subjectId } })
  const freq: Record<string, { topic: string; count: number; years: string[] }> = {}
  for (const p of papers) {
    for (const rawTopic of p.topics.split(",").map((t) => t.trim()).filter(Boolean)) {
      const topic = rawTopic.toLowerCase()
      if (!freq[topic]) freq[topic] = { topic: rawTopic, count: 0, years: [] }
      freq[topic].count += 1
      const yearLabel = p.year != null ? String(p.year) : "Year not available"
      if (!freq[topic].years.includes(yearLabel)) freq[topic].years.push(yearLabel)
    }
  }
  const topicFrequency = Object.values(freq).sort((a, b) => b.count - a.count)
  const yearCoverage = papers.reduce<Record<string, number>>((acc, p) => {
    const key = p.year != null ? String(p.year) : "Not available"
    acc[key] = (acc[key] || 0) + 1
    return acc
  }, {})
  const yearList = Object.entries(yearCoverage).map(([year, count]) => ({ year: year === "Not available" ? null : Number(year), count: yearCoverage[year] }))
  const res = ok({
    subject,
    papers: papers.length,
    topicFrequency,
    yearCoverage: yearList.sort((a, b) => (b.year ?? -1) - (a.year ?? -1)),
    disclaimer: "Historical analysis of past papers only — this is NOT a prediction of future examinations.",
  })
  res.headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate")
  return res
}

export async function createQuestionPaper(req: Request, session: SessionUser) {
  const staff = await requireRole("LIBRARIAN", "ADMIN")
  const body = await parseBody(req)
  const subjectId = requireString(body.subjectId, "Subject")
  const year = requireInt(body.year, "Year", { min: 1990, max: 2100 })
  const scheme = requireString(body.scheme, "Scheme", { min: 2, max: 60 })
  const examType = requireEnum(body.examType, "Exam type", EXAM_TYPES)
  const topics = requireString(body.topics, "Topics (comma-separated)", { min: 2, max: 400 })
  const link = requireString(body.link, "Paper link", { min: 4, max: 500 })
  const examSession = typeof body.examSession === "string" && body.examSession.trim() ? body.examSession.trim().slice(0, 40) : null
  const source = requireEnum(body.source ?? "COLLEGE_SHARED", "Source", ["VTU_OFFICIAL", "COLLEGE_SHARED"])
  const subject = await db.subject.findUnique({ where: { id: subjectId } })
  if (!subject) throw new HttpError(422, "Subject not found")
  const paper = await db.questionPaper.create({
    data: {
      title: `${subject.name} — ${scheme} ${examType === "FINAL" ? "Final Exam" : examType === "MODEL" ? "Model Paper" : "Internal Exam"} ${year}`,
      subjectId,
      departmentId: subject.departmentId,
      semester: subject.semester,
      year, scheme, examType, examSession, source, topics, link,
    },
  })
  await audit(staff.id, "QP_UPLOAD", `Added ${year} ${examType} question paper for ${subject.code}`)
  return ok({ paper }, 201)
}

export async function deleteQuestionPaper(id: string, session: SessionUser) {
  const staff = await requireRole("LIBRARIAN", "ADMIN")
  const paper = await db.questionPaper.findUnique({ where: { id } })
  if (!paper) throw new HttpError(404, "Question paper not found")
  await db.questionPaper.delete({ where: { id } })
  await audit(staff.id, "QP_DELETE", `Deleted ${paper.year} paper "${paper.title}"`)
  return ok({ success: true })
}

/* ================= STUDENT PROJECTS ================= */

export async function listProjects(q: Q, session: SessionUser | null) {
  const isStaff = !!session && session.role !== "STUDENT"
  const departmentId = q.get("departmentId") || undefined
  const year = q.get("academicYear") || undefined
  const query = q.get("query")?.trim().toLowerCase()
  const status = q.get("status") || undefined
  const technology = q.get("technology")?.trim()
  const category = q.get("category") || undefined
  const where: Record<string, unknown> = {}
  if (!isStaff) where.status = "APPROVED"
  else if (status && status !== "ALL") where.status = status
  if (departmentId) where.departmentId = departmentId
  if (year && year !== "ALL") where.academicYear = year
  if (category && category !== "ALL") where.category = category
  if (technology) where.technologies = { contains: technology.toLowerCase() }
  if (query) {
    where.OR = [
      { title: { contains: query } },
      { abstract: { contains: query } },
      { technologies: { contains: query } },
    ]
  }
  const items = await db.studentProject.findMany({
    where,
    include: {
      department: { select: { code: true, name: true } },
      guide: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  })
  const years = [...new Set(items.map((p) => p.academicYear))]
  const categories = [...new Set(items.map((p) => p.category).filter((c): c is string => !!c))]
  return ok({ items, years, categories })
}

export async function createProject(req: Request, session: SessionUser) {
  const staff = await requireRole("LIBRARIAN", "ADMIN")
  const body = await parseBody(req)
  const title = requireString(body.title, "Project title", { min: 4, max: 180 })
  const abstract = requireString(body.abstract, "Abstract", { min: 20, max: 1500 })
  const departmentId = requireString(body.departmentId, "Department")
  const academicYear = requireString(body.academicYear, "Academic year", { min: 4, max: 20 })
  const technologies = requireString(body.technologies, "Technologies", { min: 2, max: 200 })
  const category = typeof body.category === "string" && body.category.trim() ? body.category.trim().slice(0, 60) : null
  const teamMembers = typeof body.teamMembers === "string" && body.teamMembers.trim() ? body.teamMembers.trim().slice(0, 160) : null
  const link = typeof body.link === "string" && body.link.trim() ? body.link.trim().slice(0, 500) : null
  const status = requireEnum(body.status ?? "APPROVED", "Status", ["APPROVED", "PENDING"])
  const dept = await db.department.findUnique({ where: { id: departmentId } })
  if (!dept) throw new HttpError(422, "Department not found")
  const project = await db.studentProject.create({
    data: { title, abstract, departmentId, academicYear, technologies, category, guideId: staff.id, teamMembers, link, status },
  })
  await audit(staff.id, "PROJECT_ADD", `Added project "${title}" (${status})`)
  return ok({ project }, 201)
}

export async function updateProject(id: string, req: Request, session: SessionUser) {
  const staff = await requireRole("LIBRARIAN", "ADMIN")
  const body = await parseBody(req)
  const project = await db.studentProject.findUnique({ where: { id } })
  if (!project) throw new HttpError(404, "Project not found")
  const data: Record<string, unknown> = {}
  if (typeof body.status === "string") {
    data.status = requireEnum(body.status, "Status", PROJECT_STATUSES)
  }
  if (typeof body.link === "string") data.link = body.link.trim() || null
  const updated = await db.studentProject.update({ where: { id }, data })
  await audit(staff.id, "PROJECT_UPDATE", `Updated project "${project.title}" (${updated.status})`)
  return ok({ project: updated })
}

export async function deleteProject(id: string, session: SessionUser) {
  const staff = await requireRole("LIBRARIAN", "ADMIN")
  const project = await db.studentProject.findUnique({ where: { id } })
  if (!project) throw new HttpError(404, "Project not found")
  await db.studentProject.delete({ where: { id } })
  await audit(staff.id, "PROJECT_DELETE", `Deleted project "${project.title}"`)
  return ok({ success: true })
}

/* ================= UNIFIED SEARCH ================= */

export async function unifiedSearch(q: Q, session: SessionUser | null) {
  const query = (q.get("query") || "").trim().toLowerCase()
  if (query.length < 2) return ok({ query, books: [], resources: [], papers: [], projects: [] })

  const [books, resources, papers, projects] = await Promise.all([
    db.book.findMany({
      where: { searchText: { contains: query } },
      include: { category: true, copies: { select: { status: true } } },
      take: 8,
    }),
    db.digitalResource.findMany({
      where: {
        status: "APPROVED",
        OR: [{ title: { contains: query } }, { description: { contains: query } }],
      },
      include: { department: { select: { code: true } }, subject: { select: { code: true, name: true } } },
      take: 8,
    }),
    db.questionPaper.findMany({
      where: { title: { contains: query } },
      include: { subject: { select: { code: true, name: true } }, department: { select: { code: true } } },
      take: 8,
    }),
    db.studentProject.findMany({
      where: {
        status: "APPROVED",
        OR: [{ title: { contains: query } }, { abstract: { contains: query } }, { technologies: { contains: query } }],
      },
      include: { department: { select: { code: true } } },
      take: 8,
    }),
  ])
  return ok({
    query,
    books: books.map((b) => {
      const { copies, ...rest } = b
      return { ...rest, ...availabilityOf(b) }
    }),
    resources,
    papers,
    projects,
  })
}

/* ================= PUBLIC OVERVIEW (landing page data) ================= */

export async function publicOverview() {
  const [bookCount, copyCount, resourceCount, deptCount, studentCount, projectCount, paperCount] = await Promise.all([
    db.book.count(),
    db.bookCopy.count({ where: { status: { in: ["AVAILABLE", "ISSUED", "RESERVED"] } } }),
    db.digitalResource.count({ where: { status: "APPROVED" } }),
    db.department.count(),
    db.user.count({ where: { role: "STUDENT" } }),
    db.studentProject.count({ where: { status: "APPROVED" } }),
    db.questionPaper.count(),
  ])
  const departments = await db.department.findMany({
    include: { _count: { select: { books: true, subjects: true } } },
    orderBy: { code: "asc" },
  })
  const categories = await db.category.findMany({
    include: { _count: { select: { books: true } } },
    orderBy: { books: { _count: "desc" } },
    take: 8,
  })
  const featured = await db.book.findMany({
    include: { category: true, subject: true, copies: { select: { status: true } } },
    orderBy: { title: "asc" },
    take: 60,
  })
  /* "Popular on the Shelf": prefer genuine covers first, then in-stock copies, then A-Z (deterministic) */
  const featuredBooks = featured
    .slice()
    .sort((a, b) => {
      const cover = (b.coverImage ? 1 : 0) - (a.coverImage ? 1 : 0)
      if (cover !== 0) return cover
      const avail =
        b.copies.filter((c) => c.status === "AVAILABLE").length -
        a.copies.filter((c) => c.status === "AVAILABLE").length
      if (avail !== 0) return avail
      return a.title.localeCompare(b.title)
    })
    .slice(0, 8)
    .map((b) => {
      const { copies, ...rest } = b
      return { ...rest, ...availabilityOf(b) }
    })
  return ok({
    demoNotice: "Academic records (subjects, codes, papers, resources) come from verified VTU sources and VTU Adda. Physical copy counts are labelled demo inventory for testing circulation — not real college stock.",
    stats: { bookCount, copyCount, resourceCount, deptCount, studentCount, projectCount, paperCount },
    departments: departments.map((d) => ({ ...d, bookCount: d._count.books, subjectCount: d._count.subjects, _count: undefined })),
    categories: categories.map((c) => ({ ...c, bookCount: c._count.books, _count: undefined })),
    featuredBooks,
    resourceTypeLabels: RESOURCE_TYPE_LABELS,
  })
}

export { RESOURCE_STATUSES }
