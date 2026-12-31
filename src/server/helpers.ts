import { NextResponse } from "next/server"
import { ZodError } from "zod"
import { db } from "@/lib/db"
import { HttpError, type SessionUser } from "./auth"
import { daysBetween } from "./constants"

export function ok(data: unknown, status = 200) {
  return NextResponse.json(data, { status })
}

export function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

/** Wraps a route handler: converts thrown HttpError / ZodError into JSON error responses. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args)
    } catch (err) {
      if (err instanceof HttpError) return fail(err.message, err.status)
      if (err instanceof ZodError) {
        const first = err.issues[0]
        const field = first?.path?.join(".") || "input"
        return fail(`${field}: ${first?.message || "Invalid input"}`, 422)
      }
      console.error("[campusshelf api]", err)
      return fail("Something went wrong on the server. Please try again.", 500)
    }
  }
}

export async function getSettings() {
  let settings = await db.librarySettings.findUnique({ where: { id: "settings" } })
  if (!settings) {
    settings = await db.librarySettings.create({ data: { id: "settings" } })
  }
  return settings
}

export async function notify(
  userId: string,
  title: string,
  message: string,
  type: string = "INFO",
  refId?: string
) {
  // dedupe per refId so due-date reminders are not spammed on every dashboard load
  if (refId) {
    const existing = await db.notification.findFirst({ where: { userId, refId } })
    if (existing) return
  }
  await db.notification.create({ data: { userId, title, message, type, refId } })
}

export async function audit(userId: string | null | undefined, action: string, detail: string) {
  await db.auditLog.create({
    data: { userId: userId || null, action, detail },
  })
}

/** Notifies the student about due dates / overdue books (idempotent via refId). Called on dashboard + notification loads. */
export async function generateDueReminders(userId: string) {
  const active = await db.borrowing.findMany({
    where: { userId, status: "ACTIVE", returnDate: null },
    include: { book: { select: { title: true } } },
  })
  const now = new Date()
  for (const b of active) {
    const left = daysBetween(b.dueDate, now) // positive = days remaining
    if (left < 0) {
      await notify(
        userId,
        "Book overdue",
        `"${b.book.title}" is overdue by ${Math.abs(left)} day(s). Please return it to avoid further fines.`,
        "OVERDUE",
        `overdue:${b.id}`
      )
    } else if (left <= 3) {
      await notify(
        userId,
        "Due date approaching",
        `"${b.book.title}" is due in ${left === 0 ? "less than a day" : `${left} day(s)`}. Renew or return it soon.`,
        "DUE_APPROACHING",
        `due:${b.id}:${new Date(b.dueDate).toISOString().slice(0, 10)}`
      )
    }
  }
}

/** Book list shape with computed availability, used across catalogue endpoints. */
export const bookInclude = {
  category: true,
  subject: { include: { department: true } },
  department: true,
  copies: { select: { status: true } },
}

export function availabilityOf(book: { copies?: { status: string }[] }): { availableCopies: number; totalCopies: number } {
  const total = (book.copies || []).length
  const available = (book.copies || []).filter((c) => c.status === "AVAILABLE").length
  return { availableCopies: available, totalCopies: total }
}

export function requireString(v: unknown, field: string, opts?: { min?: number; max?: number }): string {
  if (typeof v !== "string" || v.trim().length < (opts?.min ?? 1)) {
    throw new HttpError(422, `${field} is required`)
  }
  const t = v.trim()
  if (opts?.max && t.length > opts.max) throw new HttpError(422, `${field} must be at most ${opts.max} characters`)
  return t
}

export function requireInt(v: unknown, field: string, opts?: { min?: number; max?: number }): number {
  const n = typeof v === "number" ? v : parseInt(String(v), 10)
  if (Number.isNaN(n)) throw new HttpError(422, `${field} must be a number`)
  if (opts?.min !== undefined && n < opts.min) throw new HttpError(422, `${field} must be at least ${opts.min}`)
  if (opts?.max !== undefined && n > opts.max) throw new HttpError(422, `${field} must be at most ${opts.max}`)
  return n
}

export function requireEnum(v: unknown, field: string, allowed: readonly string[]): string {
  if (typeof v !== "string" || !allowed.includes(v)) {
    throw new HttpError(422, `${field} must be one of: ${allowed.join(", ")}`)
  }
  return v
}

export function requireEmail(v: unknown, field: string): string {
  const s = requireString(v, field, { max: 120 }).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new HttpError(422, `${field} must be a valid email address`)
  return s
}

export function requirePassword(v: unknown, field = "Password"): string {
  const s = requireString(v, field, { min: 6, max: 72 })
  return s
}

export async function parseBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const data = await req.json()
    if (!data || typeof data !== "object") throw new HttpError(422, "Invalid JSON body")
    return data as Record<string, unknown>
  } catch (e) {
    if (e instanceof HttpError) throw e
    throw new HttpError(422, "Invalid JSON body")
  }
}

export type { SessionUser }
