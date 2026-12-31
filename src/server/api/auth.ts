import { randomBytes } from "crypto"
import { db } from "@/lib/db"
import { ROLES, type Role } from "../constants"
import {
  createSession, destroySession, getSessionUser, hashPassword, verifyPassword,
  requireUser, HttpError, type SessionUser,
} from "../auth"
import { audit, notify, ok, parseBody, requireEmail, requireInt, requirePassword, requireString, requireEnum, generateDueReminders } from "../helpers"

/* ---------------- role-based demo accounts (PART 2) ----------------
   Quick demo access authenticates the EXISTING seeded demo accounts on the
   server. It is a demonstration-environment feature: disabled in production
   deployments unless explicitly re-enabled with DEMO_ACCOUNTS_ENABLED=true.
   Accounts are never auto-created — a missing or role-changed demo account is
   reported to the user instead. */

const DEMO_ACCOUNT_PASSWORD = "password123" // seeded demo credential; a changed password disables the shortcut

const DEMO_ACCOUNTS: { role: Role; loginId: string }[] = [
  { role: "STUDENT", loginId: "CS001" },
  { role: "LIBRARIAN", loginId: "LIB001" },
  { role: "ADMIN", loginId: "ADM001" },
]

export function demoAccountsEnabled(): boolean {
  const flag = process.env.DEMO_ACCOUNTS_ENABLED
  if (flag === "false") return false
  if (flag === "true") return true
  return process.env.NODE_ENV !== "production"
}

export function publicUser(user: { id: string; loginId: string; email: string; name: string; role: string; active: boolean } & { studentProfile?: { usn: string; semester: number; department: { code: string; name: string; id: string } } | null }) {
  return {
    id: user.id,
    loginId: user.loginId,
    email: user.email,
    name: user.name,
    role: user.role,
    usn: user.studentProfile?.usn,
    semester: user.studentProfile?.semester,
    departmentCode: user.studentProfile?.department.code,
    departmentName: user.studentProfile?.department.name,
    departmentId: user.studentProfile?.department.id,
  }
}

async function mePayload(): Promise<SessionUser | null> {
  const session = await getSessionUser()
  if (!session) return null
  await generateDueReminders(session.id).catch(() => undefined)
  return session
}

export async function handleAuth(method: string, action: string, req: Request): Promise<Response> {
  const path = `${method} auth/${action}`

  if (path === "POST auth/login") {
    const body = await parseBody(req)
    const identifier = requireString(body.loginId, "Login ID / USN", { max: 64 })
    const password = requireString(body.password, "Password", { max: 72 })
    const idLower = identifier.toLowerCase()
    const user = await db.user.findFirst({
      where: {
        OR: [{ loginId: identifier }, { loginId: idLower }, { email: idLower }],
      },
      include: { studentProfile: { include: { department: true } } },
    })
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw new HttpError(401, "Invalid credentials. Please check your ID and password.")
    }
    if (!user.active) throw new HttpError(403, "This account has been deactivated. Contact the administrator.")
    await createSession(user.id, user.role as Role)
    await audit(user.id, "LOGIN", `${user.role} ${user.loginId} signed in`)
    return ok({ user: publicUser(user) })
  }

  if (path === "POST auth/register") {
    const body = await parseBody(req)
    const name = requireString(body.name, "Full name", { min: 2, max: 80 })
    const usn = requireString(body.usn, "USN / Student ID", { min: 4, max: 24 }).toUpperCase()
    // USN / Student ID format validation (PART 4): letters + digits, 4-24 chars (e.g. 1NM22CS001)
    if (!/^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{4,24}$/.test(usn)) {
      throw new HttpError(422, "USN / Student ID must be 4-24 letters and digits and contain both (e.g. 1NM22CS001)")
    }
    const email = requireEmail(body.email, "College email")
    const departmentId = requireString(body.departmentId, "Department")
    const semester = requireInt(body.semester, "Semester", { min: 1, max: 8 })
    const password = requirePassword(body.password)
    if (body.confirmPassword !== undefined && body.confirmPassword !== password) {
      throw new HttpError(422, "Passwords do not match")
    }
    const dept = await db.department.findUnique({ where: { id: departmentId } })
    if (!dept) throw new HttpError(422, "Selected department does not exist")
    const clash = await db.user.findFirst({ where: { OR: [{ email }, { loginId: usn }] } })
    if (clash) throw new HttpError(409, "An account with this USN or email already exists")
    const user = await db.user.create({
      data: {
        loginId: usn, email, passwordHash: await hashPassword(password), name, role: "STUDENT",
        studentProfile: { create: { usn, departmentId, semester } },
      },
      include: { studentProfile: { include: { department: true } } },
    })
    await createSession(user.id, "STUDENT")
    await notify(user.id, "Welcome to CampusShelf", "Your student account has been created. Explore the catalogue and digital library to get started.", "SUCCESS")
    await audit(user.id, "REGISTER", `Student registered: ${usn}`)
    return ok({ user: publicUser(user) }, 201)
  }

  if (path === "GET auth/demo-status") {
    // Public: tells the auth page whether the demonstration-environment demo shortcuts may be shown.
    if (!demoAccountsEnabled()) return ok({ enabled: false, accounts: [] })
    return ok({
      enabled: true,
      accounts: DEMO_ACCOUNTS.map(({ role, loginId }) => ({ role, loginId })),
    })
  }

  if (path === "POST auth/demo-login") {
    if (!demoAccountsEnabled()) {
      throw new HttpError(403, "Demo account shortcuts are disabled on this deployment. Use normal sign-in.")
    }
    const body = await parseBody(req)
    const role = requireEnum(body.role, "Role", ROLES) as Role
    const demo = DEMO_ACCOUNTS.find((d) => d.role === role)
    if (!demo) throw new HttpError(422, "No demo account is configured for this role.")
    const user = await db.user.findFirst({
      where: { loginId: demo.loginId },
      include: { studentProfile: { include: { department: true } } },
    })
    if (!user) {
      // Report the missing account — never silently create one with invented credentials.
      throw new HttpError(
        404,
        `The demo ${role.toLowerCase()} account (${demo.loginId}) is missing from the database. Ask an administrator to restore the seeded demo accounts — CampusShelf does not create accounts automatically.`
      )
    }
    if (user.role !== demo.role) {
      throw new HttpError(
        409,
        `Account ${demo.loginId} currently holds the ${user.role} role, not ${demo.role}. Demo shortcuts only work while the account role matches.`
      )
    }
    if (!user.active) {
      throw new HttpError(403, `The demo ${role.toLowerCase()} account (${demo.loginId}) is deactivated. Use normal sign-in or contact the administrator.`)
    }
    if (!(await verifyPassword(DEMO_ACCOUNT_PASSWORD, user.passwordHash))) {
      throw new HttpError(409, `The ${role.toLowerCase()} demo account password has been changed. Use normal sign-in with the account's current password.`)
    }
    await createSession(user.id, user.role as Role)
    await audit(user.id, "DEMO_LOGIN", `${user.role} ${user.loginId} signed in via the demo shortcut`)
    return ok({ user: publicUser(user) })
  }

  if (path === "POST auth/logout") {
    const user = await getSessionUser()
    await destroySession()
    if (user) await audit(user.id, "LOGOUT", `${user.role} ${user.loginId} signed out`)
    return ok({ success: true })
  }

  if (path === "GET auth/me") {
    const session = await mePayload()
    if (!session) return ok({ user: null, unread: 0 })
    const unread = await db.notification.count({ where: { userId: session.id, read: false } })
    return ok({ user: session, unread })
  }

  if (path === "POST auth/forgot") {
    const body = await parseBody(req)
    const identifier = requireString(body.identifier, "USN or email", { max: 120 })
    const resendKey = process.env.RESEND_API_KEY
    if (!resendKey) {
      return ok({
        success: false,
        unavailable: true,
        message: "Password recovery is temporarily unavailable because email delivery is not configured on this server. Please contact your library administrator for assistance.",
      })
    }
    const user = await db.user.findFirst({
      where: { OR: [{ loginId: identifier }, { email: identifier.toLowerCase() }] },
    })
    if (user) {
      const token = randomBytes(16).toString("hex")
      await db.user.update({
        where: { id: user.id },
        data: { resetToken: token, resetTokenExpiry: new Date(Date.now() + 15 * 60 * 1000) },
      })
      await audit(user.id, "PASSWORD_RESET_REQUEST", `Reset requested for ${user.loginId}`)
      const from = process.env.EMAIL_FROM || "CampusShelf <noreply@campusshelf.local>"
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [user.email],
          subject: "CampusShelf Password Recovery",
          text: `Use this recovery code within 15 minutes to reset your CampusShelf password: ${token}`,
        }),
      }).catch(() => undefined)
    }
    return ok({
      success: true,
      message: "If an account matches that ID or email, a recovery code has been sent to the registered email address.",
    })
  }

  if (path === "POST auth/reset") {
    const body = await parseBody(req)
    const token = requireString(body.token, "Reset token", { max: 80 })
    const password = requirePassword(body.newPassword, "New password")
    const user = await db.user.findFirst({ where: { resetToken: token, resetTokenExpiry: { gt: new Date() } } })
    if (!user) throw new HttpError(422, "This reset token is invalid or has expired.")
    await db.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(password), resetToken: null, resetTokenExpiry: null },
    })
    await audit(user.id, "PASSWORD_RESET", `Password reset completed for ${user.loginId}`)
    return ok({ success: true, message: "Password updated. You can now sign in." })
  }

  if (path === "PUT auth/profile") {
    const session = await requireUser()
    const body = await parseBody(req)
    const name = requireString(body.name, "Name", { min: 2, max: 80 })
    await db.user.update({ where: { id: session.id }, data: { name } })
    return ok({ success: true })
  }

  if (path === "PUT auth/password") {
    const session = await requireUser()
    const body = await parseBody(req)
    const current = requireString(body.currentPassword, "Current password", { max: 72 })
    const next = requirePassword(body.newPassword, "New password")
    const user = await db.user.findUnique({ where: { id: session.id } })
    if (!user || !(await verifyPassword(current, user.passwordHash))) {
      throw new HttpError(422, "Current password is incorrect")
    }
    await db.user.update({ where: { id: session.id }, data: { passwordHash: await hashPassword(next) } })
    await audit(session.id, "PASSWORD_CHANGE", "Password changed from profile")
    return ok({ success: true })
  }

  throw new HttpError(404, "Not found")
}
