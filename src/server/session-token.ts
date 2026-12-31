// Edge-safe session token helpers.
// Imported by src/proxy.ts (edge runtime) — must NOT import the Prisma client.
// Server API code goes through src/server/auth.ts, which re-uses these primitives
// and always re-reads the authoritative role from the database.

import { SignJWT, jwtVerify } from "jose"
import type { Role } from "./constants"

export const SESSION_COOKIE_NAME = "cs_session"
export const SESSION_DAYS = 7

const SECRET = new TextEncoder().encode(
  process.env.APP_SECRET || "campusshelf-demo-secret-key-change-in-production-2025"
)

export async function signSessionToken(userId: string, role: Role): Promise<string> {
  return new SignJWT({ sub: userId, role })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(SECRET)
}

export type SessionTokenPayload = { userId: string; role: Role | null }

/** Verifies the signed session cookie. Returns null for missing/invalid/expired tokens. */
export async function verifySessionToken(token: string | undefined | null): Promise<SessionTokenPayload | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, SECRET)
    const userId = payload.sub
    if (!userId) return null
    // Tokens issued before the role claim existed still verify — role falls back to null
    // and callers must treat that as "role unknown → re-authenticate".
    const role = typeof payload.role === "string" ? (payload.role as Role) : null
    return { userId, role }
  } catch {
    return null
  }
}
