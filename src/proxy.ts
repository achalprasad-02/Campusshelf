// CampusShelf proxy (Next.js 16 — previously "middleware").
// Server-side role protection for protected dashboard URLs (PART 6).
//
// The dashboards are views inside the single-page app, addressed via query
// parameters: /?view=student | /?view=librarian | /?view=admin. When such a URL
// is requested directly (typed, bookmarked, opened from an old session), this
// proxy verifies the signed session cookie BEFORE the page renders and blocks
// any role that does not match — hiding navigation buttons alone is not enough.
// Every protected data endpoint additionally re-validates the role against the
// database inside /api (see src/app/api/[...path]/route.ts), so a forged or
// stale cookie never yields protected data.

import { NextRequest, NextResponse } from "next/server"
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/server/session-token"

// Which roles may open each protected view. ADMIN may supervise the librarian
// portal (existing product behaviour); the admin portal itself is ADMIN-only.
const PROTECTED_VIEWS: Record<string, string[]> = {
  student: ["STUDENT"],
  librarian: ["LIBRARIAN", "ADMIN"],
  admin: ["ADMIN"],
}

function dashboardUrlFor(role: string | null): string {
  if (role === "ADMIN") return "/?view=admin"
  if (role === "LIBRARIAN") return "/?view=librarian"
  return "/?view=student"
}

export default async function proxy(req: NextRequest) {
  const view = req.nextUrl.searchParams.get("view")
  const allowedRoles = view ? PROTECTED_VIEWS[view] : undefined
  if (!allowedRoles) return NextResponse.next()

  const payload = await verifySessionToken(req.cookies.get(SESSION_COOKIE_NAME)?.value)

  // No valid session (or a pre-role-claim cookie): send to the authentication page.
  if (!payload) {
    return NextResponse.redirect(new URL("/?view=auth&mode=login&reason=protected", req.url))
  }

  // Role unknown from the token — re-authenticate so the signed role claim is set.
  if (!payload.role) {
    return NextResponse.redirect(new URL("/?view=auth&mode=login&reason=reauth", req.url))
  }

  if (allowedRoles.includes(payload.role)) return NextResponse.next()

  // Authenticated, but this role may not open that URL: land on their own dashboard.
  return NextResponse.redirect(new URL(dashboardUrlFor(payload.role), req.url))
}

export const config = {
  // Only the app root — the SPA's views are query-parameter based.
  matcher: "/",
}
