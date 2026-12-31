import { db } from "@/lib/db"
import { hashPassword, requireRole, HttpError } from "../auth"
import { audit, getSettings, availabilityOf, ok, parseBody, requireEmail, requireInt, requirePassword, requireString, notify } from "../helpers"

type Q = URLSearchParams

/* ================= USERS ================= */

export async function listUsers(q: Q) {
  await requireRole("ADMIN")
  const role = q.get("role") || undefined
  const query = q.get("query")?.trim().toLowerCase()
  const where: Record<string, unknown> = {}
  if (role && role !== "ALL") where.role = role
  if (query) {
    where.OR = [
      { name: { contains: query } },
      { loginId: { contains: query } },
      { email: { contains: query } },
    ]
  }
  const users = await db.user.findMany({
    where,
    include: {
      studentProfile: { include: { department: { select: { code: true, name: true } } } },
      _count: { select: { borrowings: { where: { status: "ACTIVE" } }, notifications: { where: { read: false } } } },
    },
    orderBy: [{ role: "asc" }, { name: "asc" }],
    take: 300,
  })
  return ok({
    items: users.map((u) => ({
      id: u.id, loginId: u.loginId, name: u.name, email: u.email, role: u.role, active: u.active,
      createdAt: u.createdAt,
      usn: u.studentProfile?.usn,
      department: u.studentProfile?.department.code,
      semester: u.studentProfile?.semester,
      activeLoans: u._count.borrowings,
    })),
  })
}

export async function createUser(req: Request, session: { id: string }) {
  const admin = await requireRole("ADMIN")
  const body = await parseBody(req)
  const name = requireString(body.name, "Full name", { min: 2, max: 80 })
  const loginId = requireString(body.loginId, "Staff/Admin ID", { min: 3, max: 24 }).toUpperCase()
  const email = requireEmail(body.email, "Email")
  const role = requireString(body.role, "Role")
  if (!["LIBRARIAN", "ADMIN"].includes(role)) {
    throw new HttpError(422, "Administrators can only create librarian or administrator accounts here. Students self-register.")
  }
  const password = requirePassword(body.password)
  const clash = await db.user.findFirst({ where: { OR: [{ loginId }, { email }] } })
  if (clash) throw new HttpError(409, "A user with this ID or email already exists")
  const user = await db.user.create({
    data: { loginId, email, name, role, passwordHash: await hashPassword(password) },
  })
  await audit(admin.id, "USER_CREATE", `Created ${role} account ${loginId} for ${name}`)
  return ok({ user: { id: user.id, loginId: user.loginId, role: user.role } }, 201)
}

export async function updateUser(id: string, req: Request, session: { id: string; role: string }) {
  const admin = await requireRole("ADMIN")
  const body = await parseBody(req)
  const target = await db.user.findUnique({ where: { id } })
  if (!target) throw new HttpError(404, "User not found")
  const data: Record<string, unknown> = {}

  if (typeof body.active === "boolean") {
    if (target.id === admin.id) throw new HttpError(409, "You cannot deactivate your own account.")
    data.active = body.active
  }
  if (typeof body.role === "string" && body.role !== target.role) {
    if (!["STUDENT", "LIBRARIAN", "ADMIN"].includes(body.role)) throw new HttpError(422, "Invalid role")
    if (target.id === admin.id) throw new HttpError(409, "You cannot change your own role.")
    data.role = body.role
    if (body.role !== "STUDENT") {
      // removing student role removes the profile
      await db.studentProfile.deleteMany({ where: { userId: id } })
    }
  }
  if (typeof body.name === "string" && body.name.trim().length >= 2) data.name = body.name.trim()

  const updated = await db.user.update({ where: { id }, data })
  await audit(admin.id, "USER_UPDATE", `Updated ${target.loginId} (${updated.role}, active=${updated.active})`)
  return ok({ user: { id: updated.id, loginId: updated.loginId, role: updated.role, active: updated.active } })
}

export async function deleteUser(id: string, session: { id: string }) {
  const admin = await requireRole("ADMIN")
  if (id === admin.id) throw new HttpError(409, "You cannot delete your own account.")
  const target = await db.user.findUnique({
    where: { id },
    include: { borrowings: { where: { status: "ACTIVE" } } },
  })
  if (!target) throw new HttpError(404, "User not found")
  if (target.borrowings.length > 0) {
    throw new HttpError(409, `${target.loginId} has ${target.borrowings.length} active loan(s). Record returns before deleting this account.`)
  }
  await db.user.delete({ where: { id } })
  await audit(admin.id, "USER_DELETE", `Deleted account ${target.loginId} (${target.role})`)
  return ok({ success: true })
}

export async function resetUserPassword(id: string, req: Request, session: { id: string }) {
  const admin = await requireRole("ADMIN")
  const body = await parseBody(req)
  const password = requirePassword(body.newPassword, "New password")
  const target = await db.user.findUnique({ where: { id } })
  if (!target) throw new HttpError(404, "User not found")
  await db.user.update({ where: { id }, data: { passwordHash: await hashPassword(password), resetToken: null, resetTokenExpiry: null } })
  await audit(admin.id, "USER_PASSWORD_RESET", `Reset password for ${target.loginId}`)
  return ok({ success: true })
}

/* ================= STUDENTS (librarian view) ================= */

export async function listStudents(q: Q) {
  await requireRole("LIBRARIAN", "ADMIN")
  const query = q.get("query")?.trim().toLowerCase()
  const departmentId = q.get("departmentId") || undefined
  const where: Record<string, unknown> = { role: "STUDENT" }
  if (query) {
    where.OR = [
      { name: { contains: query } },
      { loginId: { contains: query } },
      { email: { contains: query } },
      { studentProfile: { usn: { contains: query.toUpperCase() } } },
    ]
  }
  if (departmentId) where.studentProfile = { departmentId }
  const students = await db.user.findMany({
    where,
    include: {
      studentProfile: { include: { department: true } },
      _count: { select: { borrowings: { where: { status: "ACTIVE" } } } },
    },
    orderBy: { loginId: "asc" },
    take: 300,
  })
  return ok({
    items: students.map((s) => ({
      id: s.id, loginId: s.loginId, name: s.name, email: s.email, active: s.active,
      usn: s.studentProfile?.usn, semester: s.studentProfile?.semester,
      departmentCode: s.studentProfile?.department.code, departmentName: s.studentProfile?.department.name,
      activeLoans: s._count.borrowings,
    })),
  })
}

export async function getStudentDetail(id: string) {
  await requireRole("LIBRARIAN", "ADMIN")
  const student = await db.user.findUnique({
    where: { id },
    include: {
      studentProfile: { include: { department: true } },
      borrowings: {
        include: { book: { select: { title: true } }, copy: { select: { accessionNumber: true } } },
        orderBy: { issueDate: "desc" },
        take: 50,
      },
      reservations: { include: { book: { select: { title: true } } }, orderBy: { requestedAt: "desc" }, take: 20 },
    },
  })
  if (!student || student.role !== "STUDENT") throw new HttpError(404, "Student not found")
  return ok({
    student: {
      id: student.id, loginId: student.loginId, name: student.name, email: student.email, active: student.active,
      usn: student.studentProfile?.usn, semester: student.studentProfile?.semester,
      department: student.studentProfile?.department,
    },
    borrowings: student.borrowings,
    reservations: student.reservations,
  })
}

export async function toggleStudentActive(id: string, req: Request) {
  const staff = await requireRole("LIBRARIAN", "ADMIN")
  const body = await parseBody(req)
  if (typeof body.active !== "boolean") throw new HttpError(422, "active must be true or false")
  const student = await db.user.findUnique({ where: { id } })
  if (!student || student.role !== "STUDENT") throw new HttpError(404, "Student not found")
  await db.user.update({ where: { id }, data: { active: body.active } })
  await audit(staff.id, body.active ? "STUDENT_ACTIVATE" : "STUDENT_DEACTIVATE", `${body.active ? "Activated" : "Deactivated"} student ${student.loginId}`)
  return ok({ success: true })
}

/* ================= DEPARTMENTS & SUBJECTS ================= */

export async function listDepartments() {
  const departments = await db.department.findMany({
    include: {
      _count: { select: { books: true, subjects: true, students: true } },
      subjects: { orderBy: [{ semester: "asc" }, { code: "asc" }], select: { id: true, code: true, name: true, semester: true } },
    },
    orderBy: { code: "asc" },
  })
  return ok({
    items: departments.map((d) => ({
      id: d.id, code: d.code, name: d.name,
      description: d.description, hasVerifiedData: d.hasVerifiedData, dataNote: d.dataNote,
      bookCount: d._count.books, subjectCount: d._count.subjects, studentCount: d._count.students,
      subjects: d.subjects,
    })),
  })
}

export async function createDepartment(req: Request, session: { id: string }) {
  const admin = await requireRole("ADMIN")
  const body = await parseBody(req)
  const code = requireString(body.code, "Department code", { min: 2, max: 10 }).toUpperCase()
  const name = requireString(body.name, "Department name", { min: 3, max: 100 })
  const clash = await db.department.findUnique({ where: { code } })
  if (clash) throw new HttpError(409, `Department ${code} already exists`)
  const dept = await db.department.create({ data: { code, name } })
  await audit(admin.id, "DEPT_CREATE", `Created department ${code} — ${name}`)
  return ok({ department: dept }, 201)
}

export async function updateDepartment(id: string, req: Request, session: { id: string }) {
  const admin = await requireRole("ADMIN")
  const body = await parseBody(req)
  const dept = await db.department.findUnique({ where: { id } })
  if (!dept) throw new HttpError(404, "Department not found")
  const data: Record<string, unknown> = {}
  if (typeof body.name === "string" && body.name.trim().length >= 3) data.name = body.name.trim()
  const updated = await db.department.update({ where: { id }, data })
  await audit(admin.id, "DEPT_UPDATE", `Updated department ${dept.code}`)
  return ok({ department: updated })
}

export async function deleteDepartment(id: string, session: { id: string }) {
  const admin = await requireRole("ADMIN")
  const dept = await db.department.findUnique({
    where: { id },
    include: { _count: { select: { books: true, subjects: true, students: true, questionPapers: true, projects: true } } },
  })
  if (!dept) throw new HttpError(404, "Department not found")
  const total = dept._count.books + dept._count.subjects + dept._count.students + dept._count.questionPapers + dept._count.projects
  if (total > 0) throw new HttpError(409, `Cannot delete ${dept.code}: it still has ${total} linked record(s). Move or remove them first.`)
  await db.department.delete({ where: { id } })
  await audit(admin.id, "DEPT_DELETE", `Deleted department ${dept.code}`)
  return ok({ success: true })
}

export async function listSubjects(q: Q) {
  const departmentId = q.get("departmentId") || undefined
  const semester = q.get("semester") || undefined
  const scheme = q.get("scheme") || undefined
  const where: Record<string, unknown> = {}
  if (departmentId) {
    // a department lists its own subjects PLUS shared courses offered to it (alsoOfferedTo holds comma-separated dept codes)
    const dept = await db.department.findUnique({ where: { id: departmentId } })
    if (!dept) throw new HttpError(404, "Department not found")
    where.OR = [{ departmentId }, { alsoOfferedTo: { contains: dept.code } }]
  }
  if (semester) where.semester = parseInt(semester, 10) || undefined
  if (scheme && scheme !== "ALL") where.scheme = scheme
  const subjects = await db.subject.findMany({
    where,
    include: { department: { select: { code: true, name: true } }, _count: { select: { books: true, resources: true, questionPapers: true } } },
    orderBy: [{ semester: "asc" }, { code: "asc" }],
    take: 500,
  })
  return ok({ items: subjects })
}

export async function createSubject(req: Request, session: { id: string }) {
  const admin = await requireRole("ADMIN")
  const body = await parseBody(req)
  const code = requireString(body.code, "Subject code", { min: 2, max: 16 }).toUpperCase()
  const name = requireString(body.name, "Subject name", { min: 3, max: 120 })
  const departmentId = requireString(body.departmentId, "Department")
  const semester = requireInt(body.semester, "Semester", { min: 1, max: 8 })
  const clash = await db.subject.findUnique({ where: { code } })
  if (clash) throw new HttpError(409, `Subject ${code} already exists`)
  const dept = await db.department.findUnique({ where: { id: departmentId } })
  if (!dept) throw new HttpError(404, "Department not found")
  const subject = await db.subject.create({ data: { code, name, departmentId, semester } })
  await audit(admin.id, "SUBJECT_CREATE", `Created subject ${code} — ${name}`)
  return ok({ subject }, 201)
}

export async function updateSubject(id: string, req: Request, session: { id: string }) {
  const admin = await requireRole("ADMIN")
  const body = await parseBody(req)
  const subject = await db.subject.findUnique({ where: { id } })
  if (!subject) throw new HttpError(404, "Subject not found")
  const data: Record<string, unknown> = {}
  if (typeof body.name === "string" && body.name.trim().length >= 3) data.name = body.name.trim()
  if (body.semester !== undefined) data.semester = requireInt(body.semester, "Semester", { min: 1, max: 8 })
  const updated = await db.subject.update({ where: { id }, data })
  await audit(admin.id, "SUBJECT_UPDATE", `Updated subject ${subject.code}`)
  return ok({ subject: updated })
}

export async function deleteSubject(id: string, session: { id: string }) {
  const admin = await requireRole("ADMIN")
  const subject = await db.subject.findUnique({
    where: { id },
    include: { _count: { select: { books: true, resources: true, questionPapers: true } } },
  })
  if (!subject) throw new HttpError(404, "Subject not found")
  const total = subject._count.books + subject._count.resources + subject._count.questionPapers
  if (total > 0) throw new HttpError(409, `Cannot delete ${subject.code}: ${total} linked record(s) reference it.`)
  await db.subject.delete({ where: { id } })
  await audit(admin.id, "SUBJECT_DELETE", `Deleted subject ${subject.code}`)
  return ok({ success: true })
}

/* ================= SETTINGS ================= */

export async function getLibrarySettings() {
  await requireRole("LIBRARIAN", "ADMIN")
  const settings = await getSettings()
  return ok({ settings })
}

export async function updateLibrarySettings(req: Request, session: { id: string }) {
  const admin = await requireRole("ADMIN")
  const body = await parseBody(req)
  const data: Record<string, unknown> = {}
  for (const [field, min, max] of [
    ["borrowLimit", 1, 10], ["loanDays", 1, 60], ["maxRenewals", 0, 5],
    ["reservationLimit", 1, 10], ["reservationHoldDays", 1, 14], ["finePerDay", 0, 100],
  ] as const) {
    if (body[field] !== undefined) data[field] = requireInt(body[field], field, { min, max })
  }
  for (const [field, min, max] of [
    ["holidayBorrowLimit", 0, 20],
    ["maxFine", 0, 10000],
  ] as const) {
    if (body[field] === null || body[field] === "") {
      data[field] = null
    } else if (body[field] !== undefined) {
      data[field] = requireInt(body[field], field, { min, max })
    }
  }
  for (const [field, maxLen] of [
    ["holidayReturnRule", 500],
    ["openingHours", 500],
    ["holidayNotices", 1500],
  ] as const) {
    if (body[field] === null) {
      data[field] = null
    } else if (typeof body[field] === "string") {
      const trimmed = body[field].trim()
      if (trimmed.length > maxLen) throw new HttpError(422, `${field} must be at most ${maxLen} characters`)
      data[field] = trimmed.length > 0 ? trimmed : null
    }
  }
  if (typeof body.exchangeEnabled === "boolean") data.exchangeEnabled = body.exchangeEnabled
  await getSettings() // ensure exists
  const settings = await db.librarySettings.update({ where: { id: "settings" }, data })
  await audit(admin.id, "SETTINGS_UPDATE", `Updated library settings & policies`)
  return ok({ settings })
}

/* ================= ANALYTICS ================= */

export async function analytics() {
  await requireRole("LIBRARIAN", "ADMIN")
  const now = new Date()
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1)

  const [mostBorrowed, topReserved, overdue, activeBySubject, resourcesByType, copiesByStatus, recentIssues] = await Promise.all([
    db.borrowing.groupBy({ by: ["bookId"], _count: { bookId: true }, orderBy: { _count: { bookId: "desc" } }, take: 8 }),
    db.reservation.groupBy({ by: ["bookId"], _count: { bookId: true }, orderBy: { _count: { bookId: "desc" } }, take: 8 }),
    db.borrowing.findMany({
      where: { status: "ACTIVE", dueDate: { lt: now }, returnDate: null },
      include: { book: { select: { title: true } }, user: { select: { name: true, loginId: true } } },
      orderBy: { dueDate: "asc" },
    }),
    db.borrowing.findMany({
      where: { issueDate: { gte: sixMonthsAgo } },
      include: { book: { include: { subject: { select: { code: true, name: true } } } } },
    }),
    db.digitalResource.groupBy({ by: ["type"], _count: { type: true } }),
    db.bookCopy.groupBy({ by: ["status"], _count: { status: true } }),
    db.borrowing.count({ where: { issueDate: { gte: new Date(now.getTime() - 30 * 86400000) } } }),
  ])

  const bookIds = [...new Set([...mostBorrowed.map((b) => b.bookId), ...topReserved.map((b) => b.bookId)])]
  const books = await db.book.findMany({
    where: { id: { in: bookIds } },
    include: { category: true, copies: { select: { status: true } } },
  })
  const bookMap = Object.fromEntries(
    books.map((b) => [b.id, { id: b.id, title: b.title, author: b.author, ...availabilityOf(b) }])
  ) as Record<string, { id: string; title: string; author: string; availableCopies: number; totalCopies: number }>

  const mostBorrowedOut = mostBorrowed.map((m) => ({
    count: m._count.bookId,
    book: bookMap[m.bookId] ?? null,
  })).filter((x) => x.book)

  const topReservedOut = topReserved.map((m) => ({
    count: m._count.bookId,
    book: bookMap[m.bookId] ?? null,
  })).filter((x) => x.book)

  // repeated unmet demand: reserved multiple times but zero copies available right now
  const unmetDemand = topReservedOut.filter((r) => r.book && r.book.availableCopies === 0 && r.count >= 2)

  // underused: books with zero borrowings ever
  const neverBorrowed = await db.book.findMany({
    where: { borrowings: { none: {} } },
    include: { category: { select: { name: true } } },
    take: 10,
  })

  const subjectCounts: Record<string, number> = {}
  for (const b of activeBySubject) {
    const code = b.book.subject?.code || "General"
    subjectCounts[code] = (subjectCounts[code] || 0) + 1
  }
  const popularSubjects = Object.entries(subjectCounts).map(([code, count]) => ({ subject: code, count })).sort((a, b) => b.count - a.count).slice(0, 8)

  // collection gaps: categories sorted by copy availability
  const cats = await db.category.findMany({
    include: { _count: { select: { books: true } } },
  })
  const catCopies: { name: string; books: number; available: number }[] = []
  for (const c of cats) {
    const avail = await db.bookCopy.count({ where: { status: "AVAILABLE", book: { categoryId: c.id } } })
    catCopies.push({ name: c.name, books: c._count.books, available: avail })
  }
  const collectionGaps = catCopies.sort((a, b) => a.available - b.available).slice(0, 6)

  // monthly issue trend (last 6 months)
  const trend: { month: string; issues: number }[] = []
  for (let i = 5; i >= 0; i--) {
    const start = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1)
    const count = await db.borrowing.count({ where: { issueDate: { gte: start, lt: end } } })
    trend.push({ month: start.toLocaleString("en", { month: "short" }), issues: count })
  }

  return ok({
    mostBorrowed: mostBorrowedOut,
    topReserved: topReservedOut,
    unmetDemand,
    overdue,
    underused: neverBorrowed,
    popularSubjects,
    collectionGaps,
    resourcesByType,
    copiesByStatus,
    recentIssuesCount: recentIssues,
    trend,
  })
}

/* ================= AUDIT LOGS ================= */

export async function auditLogs(q: Q) {
  await requireRole("ADMIN")
  const limit = Math.min(200, parseInt(q.get("limit") || "100", 10) || 100)
  const logs = await db.auditLog.findMany({
    include: { user: { select: { name: true, role: true, loginId: true } } },
    orderBy: { createdAt: "desc" },
    take: limit,
  })
  return ok({ items: logs })
}

/* ================= SYSTEM STATS (admin) ================= */

export async function systemStats() {
  await requireRole("ADMIN")
  const [users, students, librarians, admins, books, copies, borrowings, activeLoans, reservations, resources, projects, papers, logs] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { role: "STUDENT" } }),
    db.user.count({ where: { role: "LIBRARIAN" } }),
    db.user.count({ where: { role: "ADMIN" } }),
    db.book.count(),
    db.bookCopy.count(),
    db.borrowing.count(),
    db.borrowing.count({ where: { status: "ACTIVE" } }),
    db.reservation.count(),
    db.digitalResource.count(),
    db.studentProject.count(),
    db.questionPaper.count(),
    db.auditLog.count(),
  ])
  return ok({ stats: { users, students, librarians, admins, books, copies, borrowings, activeLoans, reservations, resources, projects, papers, logs } })
}
