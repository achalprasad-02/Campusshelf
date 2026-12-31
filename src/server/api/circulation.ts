import { db } from "@/lib/db"
import { requireUser, requireRole, HttpError, type SessionUser } from "../auth"
import { audit, notify, ok, parseBody, requireEnum, requireInt, requireString, getSettings, generateDueReminders } from "../helpers"
import { daysBetween } from "../constants"

type Q = URLSearchParams

function daysLeft(dueDate: Date): number {
  return daysBetween(dueDate, new Date())
}

/* ================= RESERVATIONS ================= */

export async function listReservations(q: Q, session: { id: string; role: string }) {
  const isStaff = session.role !== "STUDENT"
  const status = q.get("status") || undefined
  const where: Record<string, unknown> = {}
  if (!isStaff) where.userId = session.id
  if (status && status !== "ALL") where.status = status
  const items = await db.reservation.findMany({
    where,
    include: {
      book: { select: { id: true, title: true, author: true, isbn: true, shelfLocation: true } },
      user: { select: { id: true, name: true, loginId: true, email: true, studentProfile: { select: { usn: true } } } },
      decidedBy: { select: { name: true } },
    },
    orderBy: { requestedAt: "desc" },
    take: 200,
  })

  /* Students see their live waitlist queue position when a copy is not yet available. */
  let itemsWithQueue = items
  if (!isStaff && items.length > 0) {
    const bookIds = [...new Set(items.map((r) => r.bookId))]
    const availability = await Promise.all(
      bookIds.map(async (bookId) => {
        const [availableCopies, ahead] = await Promise.all([
          db.bookCopy.count({ where: { bookId, status: "AVAILABLE" } }),
          db.reservation.findMany({
            where: { bookId, status: { in: ["PENDING", "APPROVED"] } },
            orderBy: { requestedAt: "asc" },
            select: { id: true, userId: true },
          }),
        ])
        return { bookId, availableCopies, queue: ahead }
      }),
    )
    const byBook = new Map(availability.map((a) => [a.bookId, a]))
    itemsWithQueue = items.map((r) => {
      const info = byBook.get(r.bookId)
      if (!info || info.availableCopies > 0 || r.status === "REJECTED" || r.status === "CANCELLED" || r.status === "FULFILLED") {
        return { ...r, queuePosition: null }
      }
      const idx = info.queue.findIndex((e) => e.id === r.id)
      return { ...r, queuePosition: idx >= 0 ? idx + 1 : null }
    })
  }
  return ok({ items: itemsWithQueue })
}

export async function createReservation(req: Request, session: { id: string; role: string }) {
  const user = await requireUser()
  if (user.role !== "STUDENT") throw new HttpError(403, "Only students can reserve books.")
  const body = await parseBody(req)
  const bookId = requireString(body.bookId, "Book")
  const note = typeof body.note === "string" ? body.note.slice(0, 300) : null

  const book = await db.book.findUnique({
    where: { id: bookId },
    include: { _count: { select: { copies: { where: { status: "AVAILABLE" } } } } },
  })
  if (!book) throw new HttpError(404, "Book not found")

  const settings = await getSettings()
  const already = await db.reservation.findFirst({
    where: { userId: user.id, bookId, status: { in: ["PENDING", "APPROVED", "READY"] } },
  })
  if (already) throw new HttpError(409, "You already have an active reservation for this book.")
  const myCount = await db.reservation.count({
    where: { userId: user.id, status: { in: ["PENDING", "APPROVED", "READY"] } },
  })
  if (myCount >= settings.reservationLimit) {
    throw new HttpError(409, `You have reached the reservation limit of ${settings.reservationLimit} active reservations.`)
  }
  const hasCopy = await db.borrowing.findFirst({ where: { userId: user.id, bookId, status: "ACTIVE" } })
  if (hasCopy) throw new HttpError(409, "You currently hold a copy of this book — no reservation needed.")

  const reservation = await db.reservation.create({
    data: { bookId, userId: user.id, note },
    include: { book: { select: { title: true } } },
  })

  const librarians = await db.user.findMany({ where: { role: { in: ["LIBRARIAN", "ADMIN"] }, active: true } })
  for (const l of librarians) {
    await notify(l.id, "New reservation request", `${user.name} (${user.loginId}) requested "${book.title}".`, "INFO", `resnew:${reservation.id}`)
  }
  await audit(user.id, "RESERVATION_CREATE", `Reserved "${book.title}"`)
  return ok({ reservation }, 201)
}

export async function updateReservation(id: string, req: Request, session: { id: string; role: string }) {
  const body = await parseBody(req)
  const action = requireString(body.action, "Action")
  const reservation = await db.reservation.findUnique({ where: { id }, include: { book: true, user: true } })
  if (!reservation) throw new HttpError(404, "Reservation not found")
  const isStaff = session.role !== "STUDENT"

  if (action === "cancel") {
    if (reservation.userId !== session.id && !isStaff) throw new HttpError(403, "Not your reservation")
    if (!["PENDING", "APPROVED"].includes(reservation.status)) {
      throw new HttpError(409, "Only pending or approved reservations can be cancelled.")
    }
    // release held copy if any
    if (reservation.copyId) {
      await db.bookCopy.update({ where: { id: reservation.copyId }, data: { status: "AVAILABLE" } })
    }
    await db.reservation.update({ where: { id }, data: { status: "CANCELLED", decidedAt: reservation.decidedAt ?? new Date() } })
    await audit(session.id, "RESERVATION_CANCEL", `Cancelled reservation for "${reservation.book.title}"`)
    return ok({ success: true })
  }

  if (!isStaff) throw new HttpError(403, "Only librarians can process reservations.")

  if (action === "reject") {
    if (reservation.copyId) {
      await db.bookCopy.update({ where: { id: reservation.copyId }, data: { status: "AVAILABLE" } })
    }
    const updated = await db.reservation.update({
      where: { id }, data: { status: "REJECTED", decidedById: session.id, decidedAt: new Date(), copyId: null },
    })
    await notify(reservation.userId, "Reservation declined", `Your reservation for "${reservation.book.title}" was declined by the library.`, "WARNING", `resdec:${id}:${Date.now()}`)
    await audit(session.id, "RESERVATION_REJECT", `Rejected reservation of "${reservation.book.title}" for ${reservation.user.loginId}`)
    return ok({ reservation: updated })
  }

  if (action === "approve") {
    if (reservation.status !== "PENDING") throw new HttpError(409, "Only pending reservations can be approved.")
    const updated = await db.reservation.update({
      where: { id }, data: { status: "APPROVED", decidedById: session.id, decidedAt: new Date() },
    })
    await notify(reservation.userId, "Reservation approved", `Your reservation for "${reservation.book.title}" was approved. Visit the circulation desk to collect the book.`, "SUCCESS", `resapp:${id}:${Date.now()}`)
    await audit(session.id, "RESERVATION_APPROVE", `Approved reservation of "${reservation.book.title}" for ${reservation.user.loginId}`)
    return ok({ reservation: updated })
  }

  if (action === "ready") {
    if (!["PENDING", "APPROVED"].includes(reservation.status)) throw new HttpError(409, "This reservation cannot be moved to ready state.")
    const settings = await getSettings()
    const copy = await db.bookCopy.findFirst({
      where: { bookId: reservation.bookId, status: "AVAILABLE" },
      orderBy: { accessionNumber: "asc" },
    })
    if (!copy) throw new HttpError(409, "No available copy to hold for this reservation yet.")
    const updated = await db.$transaction(async (tx) => {
      await tx.bookCopy.update({ where: { id: copy.id }, data: { status: "RESERVED" } })
      return tx.reservation.update({
        where: { id },
        data: { status: "READY", copyId: copy.id, decidedById: session.id, decidedAt: new Date() },
      })
    })
    void settings
    await notify(reservation.userId, "Reserved book ready", `"${reservation.book.title}" is being held for you at the desk (copy ${copy.accessionNumber}). Please collect within ${settings.reservationHoldDays} day(s).`, "SUCCESS", `resready:${id}:${Date.now()}`)
    await audit(session.id, "RESERVATION_READY", `Held copy ${copy.accessionNumber} for ${reservation.user.loginId}`)
    return ok({ reservation: updated })
  }

  if (action === "fulfil") {
    if (reservation.status !== "READY") throw new HttpError(409, "Only reservations with a held copy can be fulfilled.")
    const copyId = reservation.copyId
    if (!copyId) throw new HttpError(409, "No copy held for this reservation.")
    const settings = await getSettings()
    const dueDate = new Date(Date.now() + settings.loanDays * 86400000)
    const updated = await db.$transaction(async (tx) => {
      await tx.bookCopy.update({ where: { id: copyId }, data: { status: "ISSUED" } })
      await tx.borrowing.create({
        data: { copyId, bookId: reservation.bookId, userId: reservation.userId, issuedById: session.id, dueDate, status: "ACTIVE" },
      })
      return tx.reservation.update({ where: { id }, data: { status: "FULFILLED" } })
    })
    await notify(reservation.userId, "Book issued", `"${reservation.book.title}" has been issued to you. Due date: ${dueDate.toDateString()}.`, "SUCCESS", `resfulfil:${id}:${Date.now()}`)
    await audit(session.id, "RESERVATION_FULFIL", `Issued "${reservation.book.title}" to ${reservation.user.loginId} from reservation`)
    return ok({ reservation: updated })
  }

  throw new HttpError(422, "Unknown action. Use approve, reject, ready, fulfil or cancel.")
}

/* ================= BORROWINGS ================= */

export async function listBorrowings(q: Q, session: { id: string; role: string }) {
  const isStaff = session.role !== "STUDENT"
  const status = q.get("status") || undefined
  const overdue = q.get("overdue") === "1"
  const where: Record<string, unknown> = {}
  if (!isStaff) where.userId = session.id
  if (status && status !== "ALL") where.status = status
  if (overdue) {
    where.status = "ACTIVE"
    where.dueDate = { lt: new Date() }
    where.returnDate = null
  }
  const items = await db.borrowing.findMany({
    where,
    include: {
      book: { select: { id: true, title: true, author: true, isbn: true, shelfLocation: true, category: { select: { name: true } } } },
      copy: { select: { id: true, accessionNumber: true } },
      user: { select: { id: true, name: true, loginId: true, email: true, studentProfile: { select: { usn: true } } } },
      issuedBy: { select: { name: true } },
    },
    orderBy: { issueDate: "desc" },
    take: 300,
  })
  const settings = await getSettings()
  const enriched = items.map((b) => {
    const left = b.status === "ACTIVE" && !b.returnDate ? daysLeft(b.dueDate) : null
    return {
      ...b,
      daysLeft: left,
      overdue: left !== null && left < 0,
      estimatedFine: left !== null && left < 0 ? Math.abs(left) * settings.finePerDay : 0,
    }
  })
  return ok({ items: enriched, finePerDay: settings.finePerDay })
}

export async function issueBook(req: Request, session: { id: string; role: string }) {
  const staff = await requireRole("LIBRARIAN", "ADMIN")
  const body = await parseBody(req)
  const userId = requireString(body.userId, "Student")
  const copyId = requireString(body.copyId, "Copy")
  const dueDays = body.dueDays !== undefined ? requireInt(body.dueDays, "Loan duration (days)", { min: 1, max: 90 }) : undefined

  const settings = await getSettings()
  const student = await db.user.findUnique({ where: { id: userId }, include: { studentProfile: true } })
  if (!student || student.role !== "STUDENT") throw new HttpError(422, "Select a valid student.")
  if (!student.active) throw new HttpError(422, "This student account is deactivated.")

  // eligibility: overdue books
  const overdueCount = await db.borrowing.count({ where: { userId, status: "ACTIVE", dueDate: { lt: new Date() }, returnDate: null } })
  if (overdueCount > 0) throw new HttpError(409, `This student has ${overdueCount} overdue book(s). Returns must be completed before a new issue.`)
  const activeCount = await db.borrowing.count({ where: { userId, status: "ACTIVE", returnDate: null } })
  if (activeCount >= settings.borrowLimit) throw new HttpError(409, `Borrowing limit reached (${settings.borrowLimit} books).`)

  const copy = await db.bookCopy.findUnique({ where: { id: copyId }, include: { book: true } })
  if (!copy) throw new HttpError(404, "Copy not found")
  if (copy.status !== "AVAILABLE") throw new HttpError(409, `Copy ${copy.accessionNumber} is not available (current status: ${copy.status}).`)

  const alreadyHolds = await db.borrowing.findFirst({ where: { userId, bookId: copy.bookId, status: "ACTIVE" } })
  if (alreadyHolds) throw new HttpError(409, `Student already holds a copy of "${copy.book.title}".`)

  const dueDate = new Date(Date.now() + (dueDays ?? settings.loanDays) * 86400000)
  const borrowing = await db.$transaction(async (tx) => {
    await tx.bookCopy.update({ where: { id: copyId }, data: { status: "ISSUED" } })
    return tx.borrowing.create({
      data: { copyId, bookId: copy.bookId, userId, issuedById: staff.id, dueDate, status: "ACTIVE" },
      include: { book: { select: { title: true } }, user: { select: { name: true, loginId: true } } },
    })
  })
  await notify(userId, "Book issued", `"${copy.book.title}" has been issued to you. Due date: ${dueDate.toDateString()}.`, "SUCCESS", `issue:${borrowing.id}`)
  await audit(staff.id, "BOOK_ISSUE", `Issued copy ${copy.accessionNumber} of "${copy.book.title}" to ${student.loginId}, due ${dueDate.toDateString()}`)
  return ok({ borrowing }, 201)
}

export async function returnBook(id: string, session: { id: string; role: string }) {
  const staff = await requireRole("LIBRARIAN", "ADMIN")
  const borrowing = await db.borrowing.findUnique({
    where: { id },
    include: { book: true, copy: true, user: { select: { name: true, loginId: true } } },
  })
  if (!borrowing) throw new HttpError(404, "Borrowing record not found")
  if (borrowing.status !== "ACTIVE" || borrowing.returnDate) throw new HttpError(409, "This book has already been returned.")

  const now = new Date()
  const overdueDays = Math.max(0, daysBetween(now, borrowing.dueDate))
  const settings = await getSettings()
  const fine = overdueDays * settings.finePerDay

  const updated = await db.$transaction(async (tx) => {
    await tx.bookCopy.update({ where: { id: borrowing.copyId }, data: { status: "AVAILABLE" } })
    return tx.borrowing.update({
      where: { id },
      data: { returnDate: now, status: "RETURNED" },
    })
  })

  await notify(borrowing.userId, "Book returned", `"${borrowing.book.title}" was returned successfully.${overdueDays > 0 ? ` It was ${overdueDays} day(s) overdue; estimated fine: ₹${fine}.` : ""}`, "SUCCESS", `return:${id}:${Date.now()}`)

  // auto-notify waiting reservations that the book may now be available
  const waiting = await db.reservation.findFirst({
    where: { bookId: borrowing.bookId, status: { in: ["PENDING", "APPROVED"] } },
    orderBy: { requestedAt: "asc" },
  })
  if (waiting) {
    await notify(waiting.userId, "Reserved book available", `A copy of "${borrowing.book.title}" is now available. Contact the circulation desk.`, "INFO", `avail:${borrowing.bookId}:${now.toISOString().slice(0, 13)}`)
  }

  await audit(staff.id, "BOOK_RETURN", `Recorded return of "${borrowing.book.title}" from ${borrowing.user.loginId}${overdueDays > 0 ? ` (${overdueDays}d overdue, fine ₹${fine})` : ""}`)
  return ok({ borrowing: updated, overdueDays, fine })
}

export async function renewBook(id: string, session: { id: string; role: string }) {
  const user = await requireUser()
  const borrowing = await db.borrowing.findUnique({ where: { id }, include: { book: true, user: true } })
  if (!borrowing) throw new HttpError(404, "Borrowing record not found")
  if (borrowing.status !== "ACTIVE") throw new HttpError(409, "Only active loans can be renewed.")
  const isOwner = borrowing.userId === user.id
  const isStaff = user.role !== "STUDENT"
  if (!isOwner && !isStaff) throw new HttpError(403, "You can only renew your own loans.")

  const settings = await getSettings()
  if (borrowing.renewals >= settings.maxRenewals) {
    throw new HttpError(409, `Renewal limit reached (${settings.maxRenewals} renewals per loan). Please return the book.`)
  }
  const left = daysLeft(borrowing.dueDate)
  if (left < 0 && !isStaff) throw new HttpError(409, "This book is overdue — renewals are not allowed. Please return it.")
  const pendingReservation = await db.reservation.findFirst({
    where: { bookId: borrowing.bookId, status: { in: ["PENDING", "APPROVED", "READY"] } },
  })
  if (pendingReservation && !isStaff) {
    throw new HttpError(409, "Another student has reserved this book, so renewal is blocked. Please return it on time.")
  }
  const newDue = new Date(borrowing.dueDate.getTime() + settings.loanDays * 86400000)
  const updated = await db.borrowing.update({ where: { id }, data: { dueDate: newDue, renewals: { increment: 1 } } })
  if (!isStaff) {
    await audit(user.id, "BOOK_RENEW", `Renewed "${borrowing.book.title}", new due date ${newDue.toDateString()}`)
    const librarians = await db.user.findMany({ where: { role: { in: ["LIBRARIAN", "ADMIN"] }, active: true } })
    for (const l of librarians) {
      await notify(l.id, "Loan renewed", `${user.name} (${user.loginId}) renewed "${borrowing.book.title}". New due date: ${newDue.toDateString()}.`, "INFO", `renew:${id}:${Date.now()}`)
    }
  }
  return ok({ borrowing: updated })
}

/* ================= SAVED BOOKS (WISHLIST) ================= */

export async function listSavedBooks(session: { id: string }) {
  const items = await db.savedBook.findMany({
    where: { userId: session.id },
    include: {
      book: { include: { category: true, subject: true, _count: { select: { copies: { where: { status: "AVAILABLE" } } } } } },
    },
    orderBy: { createdAt: "desc" },
  })
  const mapped = items.map((s) => ({
    ...s,
    book: { ...s.book, availableCopies: s.book._count.copies, _count: undefined },
  }))
  return ok({ items: mapped })
}

export async function toggleSavedBook(req: Request, session: { id: string }) {
  const body = await parseBody(req)
  const bookId = requireString(body.bookId, "Book")
  const existing = await db.savedBook.findUnique({ where: { userId_bookId: { userId: session.id, bookId } } })
  if (existing) {
    await db.savedBook.delete({ where: { id: existing.id } })
    return ok({ saved: false })
  }
  await db.savedBook.create({ data: { userId: session.id, bookId } })
  return ok({ saved: true })
}

/* ================= PURCHASE REQUESTS ================= */

export async function listPurchaseRequests(q: Q, session: { id: string; role: string }) {
  const isStaff = session.role !== "STUDENT"
  const status = q.get("status") || undefined
  const where: Record<string, unknown> = {}
  if (!isStaff) where.userId = session.id
  if (status && status !== "ALL") where.status = status
  const items = await db.bookPurchaseRequest.findMany({
    where,
    include: { user: { select: { name: true, loginId: true, email: true, studentProfile: { select: { usn: true } } } }, decidedBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  })
  return ok({ items })
}

export async function createPurchaseRequest(req: Request, session: { id: string }) {
  const body = await parseBody(req)
  const title = requireString(body.title, "Book title", { min: 2, max: 160 })
  const author = requireString(body.author, "Author", { min: 2, max: 120 })
  const subject = requireString(body.subject, "Subject", { min: 2, max: 100 })
  const reason = requireString(body.reason, "Reason", { min: 10, max: 600 })
  const isbn = typeof body.isbn === "string" && body.isbn.trim() ? body.isbn.trim().slice(0, 24) : null
  const pr = await db.bookPurchaseRequest.create({
    data: { userId: session.id, title, author, isbn, subject, reason },
  })
  const librarians = await db.user.findMany({ where: { role: { in: ["LIBRARIAN", "ADMIN"] }, active: true } })
  for (const l of librarians) {
    await notify(l.id, "Purchase suggestion received", `A new book purchase suggestion ("${title}") was submitted for review.`, "INFO", `pr:${pr.id}`)
  }
  await audit(session.id, "PURCHASE_REQUEST", `Suggested "${title}" for purchase`)
  return ok({ request: pr }, 201)
}

export async function updatePurchaseRequest(id: string, req: Request, session: { id: string; role: string }) {
  await requireRole("LIBRARIAN", "ADMIN")
  const body = await parseBody(req)
  const status = requireString(body.status, "Status")
  if (!["PENDING", "APPROVED", "REJECTED"].includes(status)) throw new HttpError(422, "Invalid status")
  const adminNote = typeof body.adminNote === "string" ? body.adminNote.slice(0, 300) : undefined
  const pr = await db.bookPurchaseRequest.findUnique({ where: { id } })
  if (!pr) throw new HttpError(404, "Purchase request not found")
  const updated = await db.bookPurchaseRequest.update({
    where: { id },
    data: { status, adminNote, decidedById: session.id, decidedAt: new Date() },
  })
  await notify(
    pr.userId,
    status === "APPROVED" ? "Purchase suggestion approved" : "Purchase suggestion reviewed",
    status === "APPROVED"
      ? `Your suggestion "${pr.title}" was approved. The library will procure it.`
      : `Your suggestion "${pr.title}" was not approved at this time.${adminNote ? ` Note: ${adminNote}` : ""}`,
    status === "APPROVED" ? "SUCCESS" : "WARNING",
    `prdec:${id}:${Date.now()}`
  )
  await audit(session.id, "PURCHASE_DECISION", `${status} purchase suggestion "${pr.title}"`)
  return ok({ request: updated })
}

/* ================= BOOK EXCHANGE ================= */

export async function listExchanges(q: Q, session: { id: string; role: string }) {
  const isStaff = session.role !== "STUDENT"
  const status = q.get("status") || undefined
  const where: Record<string, unknown> = {}
  if (!isStaff) where.userId = session.id
  if (status && status !== "ALL") where.status = status
  const items = await db.bookExchangeRequest.findMany({
    where,
    include: {
      user: { select: { id: true, name: true, loginId: true, email: true, studentProfile: { select: { usn: true } } } },
      offeredBook: { select: { id: true, title: true, author: true, isbn: true } },
      requestedBook: { select: { id: true, title: true, author: true, isbn: true } },
      decidedBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  })
  return ok({ items })
}

export async function createExchangeRequest(req: Request, session: { id: string; role: string }) {
  const user = await requireUser()
  if (user.role !== "STUDENT") throw new HttpError(403, "Only students can submit exchange requests.")
  const settings = await getSettings()
  if (!settings.exchangeEnabled) throw new HttpError(409, "The book exchange programme is currently disabled by the library.")
  const body = await parseBody(req)
  const offeredBookId = requireString(body.offeredBookId, "Book you are offering")
  const requestedBookId = typeof body.requestedBookId === "string" && body.requestedBookId ? body.requestedBookId : null
  const note = typeof body.note === "string" ? body.note.slice(0, 400) : null

  const holding = await db.borrowing.findFirst({
    where: { userId: user.id, bookId: offeredBookId, status: "ACTIVE", returnDate: null },
    include: { book: { select: { title: true } } },
  })
  if (!holding) throw new HttpError(409, "You can only offer a book that is currently issued to you.")
  if (requestedBookId === offeredBookId) throw new HttpError(422, "The offered and requested books must be different.")
  if (requestedBookId) {
    const rb = await db.book.findUnique({ where: { id: requestedBookId } })
    if (!rb) throw new HttpError(404, "Requested book not found in the catalogue.")
    const dup = await db.bookExchangeRequest.findFirst({
      where: { userId: user.id, status: { in: ["PENDING", "APPROVED"] } },
    })
    if (dup) throw new HttpError(409, "You already have an open exchange request. Wait for it to be processed.")
  }
  const ex = await db.bookExchangeRequest.create({
    data: { userId: user.id, offeredBookId, requestedBookId, note },
    include: { offeredBook: { select: { title: true } }, requestedBook: { select: { title: true } } },
  })
  const librarians = await db.user.findMany({ where: { role: { in: ["LIBRARIAN", "ADMIN"] }, active: true } })
  for (const l of librarians) {
    await notify(l.id, "Exchange request submitted", `${user.name} (${user.loginId}) requested a book exchange.`, "INFO", `ex:${ex.id}`)
  }
  await audit(user.id, "EXCHANGE_CREATE", `Exchange request: offer "${holding.book.title}"`)
  return ok({ exchange: ex }, 201)
}

export async function updateExchangeRequest(id: string, req: Request, session: { id: string; role: string }) {
  const staff = await requireRole("LIBRARIAN", "ADMIN")
  const body = await parseBody(req)
  const action = requireString(body.action, "Action")
  const ex = await db.bookExchangeRequest.findUnique({
    where: { id },
    include: {
      user: true, offeredBook: true, requestedBook: true,
    },
  })
  if (!ex) throw new HttpError(404, "Exchange request not found")

  if (action === "approve" || action === "reject") {
    if (ex.status !== "PENDING") throw new HttpError(409, "Only pending exchange requests can be approved or rejected.")
    const status = action === "approve" ? "APPROVED" : "REJECTED"
    await db.bookExchangeRequest.update({ where: { id }, data: { status, decidedById: staff.id, decidedAt: new Date() } })
    await notify(
      ex.userId,
      action === "approve" ? "Exchange approved" : "Exchange rejected",
      action === "approve"
        ? `Your exchange offer of "${ex.offeredBook.title}" was approved. Visit the circulation desk to complete the exchange.`
        : `Your exchange request involving "${ex.offeredBook.title}" was rejected.`,
      action === "approve" ? "SUCCESS" : "WARNING",
      `exdec:${id}:${Date.now()}`
    )
    await audit(staff.id, action === "approve" ? "EXCHANGE_APPROVE" : "EXCHANGE_REJECT", `${status} exchange request of ${ex.user.loginId}`)
    return ok({ success: true })
  }

  if (action === "complete") {
    if (ex.status !== "APPROVED") throw new HttpError(409, "Approve the request before completing the exchange.")
    const settings = await getSettings()
    // find the student's active borrowing of the offered book
    const offered = await db.borrowing.findFirst({
      where: { userId: ex.userId, bookId: ex.offeredBookId, status: "ACTIVE", returnDate: null },
    })
    if (!offered) throw new HttpError(409, "The student no longer holds the offered book; the exchange cannot be completed.")

    if (ex.requestedBookId) {
      const requestedCopy = await db.bookCopy.findFirst({
        where: { bookId: ex.requestedBookId, status: "AVAILABLE" },
        orderBy: { accessionNumber: "asc" },
      })
      if (!requestedCopy) throw new HttpError(409, "No copy of the requested book is currently available.")
      const activeCount = await db.borrowing.count({ where: { userId: ex.userId, status: "ACTIVE", returnDate: null } })
      if (activeCount >= settings.borrowLimit) throw new HttpError(409, "Student is at their borrowing limit; return the offered book first.")
      const dueDate = new Date(Date.now() + settings.loanDays * 86400000)
      const reqBook = ex.requestedBook!
      await db.$transaction(async (tx) => {
        await tx.bookCopy.update({ where: { id: offered.copyId }, data: { status: "AVAILABLE" } })
        await tx.borrowing.update({ where: { id: offered.id }, data: { status: "RETURNED", returnDate: new Date() } })
        await tx.bookCopy.update({ where: { id: requestedCopy.id }, data: { status: "ISSUED" } })
        await tx.borrowing.create({
          data: { copyId: requestedCopy.id, bookId: ex.requestedBookId!, userId: ex.userId, issuedById: staff.id, dueDate, status: "ACTIVE" },
        })
        await tx.bookExchangeRequest.update({ where: { id }, data: { status: "COMPLETED", decidedById: staff.id, decidedAt: new Date() } })
      })
      await notify(ex.userId, "Exchange completed", `Exchange completed: "${ex.offeredBook.title}" returned and "${reqBook.title}" issued to you. Due date: ${dueDate.toDateString()}.`, "SUCCESS", `exdone:${id}:${Date.now()}`)
      await audit(staff.id, "EXCHANGE_COMPLETE", `Completed exchange for ${ex.user.loginId}: returned "${ex.offeredBook.title}", issued "${reqBook.title}"`)
      return ok({ success: true })
    } else {
      // no replacement requested: treat as supervised return
      await db.$transaction(async (tx) => {
        await tx.bookCopy.update({ where: { id: offered.copyId }, data: { status: "AVAILABLE" } })
        await tx.borrowing.update({ where: { id: offered.id }, data: { status: "RETURNED", returnDate: new Date() } })
        await tx.bookExchangeRequest.update({ where: { id }, data: { status: "COMPLETED", decidedById: staff.id, decidedAt: new Date() } })
      })
      await notify(ex.userId, "Exchange completed", `Your supervised return of "${ex.offeredBook.title}" was completed.`, "SUCCESS", `exdone:${id}:${Date.now()}`)
      await audit(staff.id, "EXCHANGE_COMPLETE", `Completed supervised return for ${ex.user.loginId}: "${ex.offeredBook.title}"`)
      return ok({ success: true })
    }
  }

  throw new HttpError(422, "Unknown action. Use approve, reject or complete.")
}

/* ================= NOTIFICATIONS ================= */

export async function listNotifications(session: { id: string; role: string }) {
  if (session.role === "STUDENT") await generateDueReminders(session.id).catch(() => undefined)
  const items = await db.notification.findMany({
    where: { userId: session.id },
    orderBy: { createdAt: "desc" },
    take: 60,
  })
  const unread = items.filter((n) => !n.read).length
  return ok({ items, unread })
}

export async function markNotificationRead(id: string, session: { id: string }) {
  await db.notification.updateMany({ where: { id, userId: session.id }, data: { read: true } })
  return ok({ success: true })
}

export async function markAllNotificationsRead(session: { id: string }) {
  await db.notification.updateMany({ where: { userId: session.id, read: false }, data: { read: true } })
  return ok({ success: true })
}

/* ================= DASHBOARDS ================= */

/* ---- recently viewed (books / resources / papers) ---- */

export async function recordRecentlyViewed(req: Request, session: { id: string; role: string }) {
  const user = await requireUser()
  if (user.role !== "STUDENT") return ok({ success: true })
  const body = await parseBody(req)
  const itemType = requireEnum(body.itemType, "Item type", ["BOOK", "RESOURCE", "PAPER"])
  const itemId = requireString(body.itemId, "Item")
  const title = requireString(body.title, "Title", { min: 1, max: 200 })
  await db.recentlyViewed.upsert({
    where: { userId_itemType_itemId: { userId: user.id, itemType, itemId } },
    update: { viewedAt: new Date(), title },
    create: { userId: user.id, itemType, itemId, title },
  })
  // keep only the most recent 40 entries per student
  const stale = await db.recentlyViewed.findMany({
    where: { userId: user.id },
    orderBy: { viewedAt: "desc" },
    skip: 40,
  })
  if (stale.length > 0) {
    await db.recentlyViewed.deleteMany({ where: { id: { in: stale.map((s) => s.id) } } })
  }
  return ok({ success: true })
}

export async function listRecentlyViewed(session: { id: string; role: string }) {
  const items = await db.recentlyViewed.findMany({
    where: { userId: session.id },
    orderBy: { viewedAt: "desc" },
    take: 24,
  })
  return ok({ items })
}

/** Remove one entry from a student's recently-viewed feed. Only the feed
 * entry is deleted — the underlying book/resource/paper record is untouched. */
export async function deleteRecentlyViewed(id: string, session: { id: string; role: string }) {
  const item = await db.recentlyViewed.findUnique({ where: { id } })
  if (!item) throw new HttpError(404, "Entry not found")
  if (item.userId !== session.id) throw new HttpError(403, "You can only remove your own recently-viewed entries")
  await db.recentlyViewed.delete({ where: { id } })
  return ok({ success: true })
}

export async function studentDashboard(session: SessionUser) {
  const userId = session.id
  await generateDueReminders(userId).catch(() => undefined)
  const settings = await getSettings()
  const [borrowed, returned, reservations, purchases, exchanges, savedCount, unread, recs, recent] = await Promise.all([
    db.borrowing.findMany({
      where: { userId, status: "ACTIVE", returnDate: null },
      include: { book: { select: { id: true, title: true, author: true, shelfLocation: true, category: { select: { name: true } } } }, copy: { select: { accessionNumber: true } } },
      orderBy: { dueDate: "asc" },
    }),
    db.borrowing.count({ where: { userId, status: "RETURNED" } }),
    db.reservation.findMany({
      where: { userId, status: { in: ["PENDING", "APPROVED", "READY"] } },
      include: { book: { select: { id: true, title: true, author: true } } },
      orderBy: { requestedAt: "desc" },
    }),
    db.bookPurchaseRequest.findMany({ where: { userId, status: "PENDING" }, take: 10 }),
    db.bookExchangeRequest.findMany({
      where: { userId, status: { in: ["PENDING", "APPROVED"] } },
      include: { offeredBook: { select: { title: true } }, requestedBook: { select: { title: true } } },
      take: 10,
    }),
    db.savedBook.count({ where: { userId } }),
    db.notification.count({ where: { userId, read: false } }),
    session.departmentId
      ? db.digitalResource.findMany({
          where: { status: "APPROVED", departmentId: session.departmentId, semester: session.semester ?? undefined },
          include: { subject: { select: { name: true, code: true } } },
          orderBy: { createdAt: "desc" },
          take: 5,
        })
      : Promise.resolve([] as { id: string; title: string; type: string; link: string; subject: { name: string; code: true } | null }[]),
    db.recentlyViewed.findMany({ where: { userId }, orderBy: { viewedAt: "desc" }, take: 12 }),
  ])
  const borrowedEnriched = borrowed.map((b) => {
    const left = daysLeft(b.dueDate)
    return { ...b, daysLeft: left, overdue: left < 0 }
  })
  const overdueCount = borrowedEnriched.filter((b) => b.overdue).length
  const upcomingDue = borrowedEnriched.filter((b) => !b.overdue && b.daysLeft <= 3).length
  return ok({
    borrowed: borrowedEnriched,
    stats: {
      activeLoans: borrowed.length,
      returnedCount: returned,
      activeReservations: reservations.length,
      pendingRequests: purchases.length + exchanges.length,
      savedCount,
      unreadNotifications: unread,
      overdueCount,
      upcomingDue,
    },
    reservations,
    pendingPurchases: purchases,
    pendingExchanges: exchanges,
    recommended: recs,
    recentlyViewed: recent,
    settings,
  })
}

export async function librarianDashboard() {
  const now = new Date()
  const settings = await getSettings()
  const [totalBooks, totalCopies, availableCopies, issuedCopies, damagedLost, activeLoans, overdue, pendingReservations, pendingExchanges, pendingPurchases, pendingResources, studentCount, recentActivity] = await Promise.all([
    db.book.count(),
    db.bookCopy.count(),
    db.bookCopy.count({ where: { status: "AVAILABLE" } }),
    db.bookCopy.count({ where: { status: "ISSUED" } }),
    db.bookCopy.count({ where: { status: { in: ["DAMAGED", "LOST"] } } }),
    db.borrowing.count({ where: { status: "ACTIVE", returnDate: null } }),
    db.borrowing.findMany({
      where: { status: "ACTIVE", dueDate: { lt: now }, returnDate: null },
      include: { book: { select: { title: true } }, user: { select: { name: true, loginId: true } } },
      orderBy: { dueDate: "asc" },
    }),
    db.reservation.count({ where: { status: "PENDING" } }),
    db.bookExchangeRequest.count({ where: { status: "PENDING" } }),
    db.bookPurchaseRequest.count({ where: { status: "PENDING" } }),
    db.digitalResource.count({ where: { status: "PENDING" } }),
    db.user.count({ where: { role: "STUDENT" } }),
    db.auditLog.findMany({ include: { user: { select: { name: true, role: true } } }, orderBy: { createdAt: "desc" }, take: 12 }),
  ])
  const dueSoon = await db.borrowing.count({
    where: { status: "ACTIVE", returnDate: null, dueDate: { gte: now, lte: new Date(Date.now() + 3 * 86400000) } },
  })
  return ok({
    stats: { totalBooks, totalCopies, availableCopies, issuedCopies, damagedLost, activeLoans, overdueCount: overdue.length, dueSoon, pendingReservations, pendingExchanges, pendingPurchases, pendingResources, studentCount },
    overdue,
    recentActivity,
    settings,
  })
}
