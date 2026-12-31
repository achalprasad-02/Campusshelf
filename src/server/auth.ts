import { cookies } from "next/headers"
import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import {
  SESSION_COOKIE_NAME, SESSION_DAYS, signSessionToken,
  verifySessionToken as verifyTokenPayload, type SessionTokenPayload,
} from "./session-token"
import type { Role } from "./constants"

export type SessionUser = {
  id: string
  loginId: string
  email: string
  name: string
  role: Role
  active: boolean
  usn?: string
  departmentCode?: string
  departmentName?: string
  departmentId?: string
  semester?: number
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10)
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash)
}

export async function createSession(userId: string, role: Role): Promise<void> {
  const token = await signSessionToken(userId, role)
  const store = await cookies()
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: false, // sandbox preview runs behind a proxy without https termination locally
    maxAge: SESSION_DAYS * 24 * 60 * 60,
    path: "/",
  })
}

export async function destroySession(): Promise<void> {
  const store = await cookies()
  store.delete(SESSION_COOKIE_NAME)
}

/** Reads the session cookie, verifies the JWT, loads a fresh user record from DB. Returns null when unauthenticated. */
export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const store = await cookies()
    const token = store.get(SESSION_COOKIE_NAME)?.value
    const payload: SessionTokenPayload | null = await verifyTokenPayload(token)
    if (!payload) return null
    const userId = payload.userId
    const user = await db.user.findUnique({
      where: { id: userId },
      include: { studentProfile: { include: { department: true } } },
    })
    if (!user || !user.active) return null
    return {
      id: user.id,
      loginId: user.loginId,
      email: user.email,
      name: user.name,
      role: user.role as Role,
      active: user.active,
      usn: user.studentProfile?.usn,
      departmentCode: user.studentProfile?.department.code,
      departmentName: user.studentProfile?.department.name,
      departmentId: user.studentProfile?.departmentId,
      semester: user.studentProfile?.semester,
    }
  } catch {
    return null
  }
}

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user) throw new HttpError(401, "You must be signed in to do that.")
  return user
}

export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const user = await requireUser()
  if (!roles.includes(user.role)) {
    throw new HttpError(403, "You do not have permission to perform this action.")
  }
  return user
}
