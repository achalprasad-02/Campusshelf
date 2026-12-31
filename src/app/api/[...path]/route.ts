import { NextResponse } from "next/server"
import { getSessionUser, HttpError, type SessionUser } from "@/server/auth"
import { fail, handler } from "@/server/helpers"
import { handleAuth } from "@/server/api/auth"
import * as books from "@/server/api/books"
import * as circ from "@/server/api/circulation"
import * as digi from "@/server/api/digital"
import * as archiveApi from "@/server/api/archive"
import * as adminApi from "@/server/api/admin"
import * as reader from "@/server/api/reader"
import * as knowledge from "@/server/api/knowledge"
import * as googleBooks from "@/server/api/google-books"

export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ path: string[] }> }

type RouteDef = {
  pattern: string
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  auth: "public" | "user" | "staff" | "admin"
  fn: (args: {
    req: Request
    params: Record<string, string>
    q: URLSearchParams
    session: SessionUser | null
  }) => Promise<Response>
}

function def(method: RouteDef["method"], pattern: string, fn: RouteDef["fn"], auth: RouteDef["auth"] = "user"): RouteDef {
  return { method, pattern, fn, auth }
}

const routes: RouteDef[] = [
  // ---- public ----
  def("GET", "public/overview", ({ }) => digi.publicOverview(), "public"),
  def("GET", "search", ({ q, session }) => digi.unifiedSearch(q, session), "public"),
  def("GET", "departments", ({ }) => adminApi.listDepartments(), "public"),
  def("GET", "archive-projects", ({ q }) => archiveApi.listArchiveProjects(q), "user"),
  def("GET", "subjects", ({ q }) => adminApi.listSubjects(q), "public"),
  def("GET", "catalogue/filters", ({ }) => books.catalogueFilters(), "public"),
  def("GET", "reader/proxy", ({ q }) => reader.proxyDocument(q), "public"),

  // ---- books ----
  def("GET", "books", ({ q, session }) => books.listBooks(q, session?.role !== undefined && session.role !== "STUDENT"), "user"),
  def("POST", "books", ({ req, session }) => books.createBook(req, session!.id), "staff"),
  def("GET", "books/:id", ({ params, session }) => books.getBook(params.id, session), "user"),
  def("GET", "books/:id/online-access", ({ params }) => books.getBookOnlineAccess(params.id), "user"),
  def("GET", "books/:id/linkable-resources", ({ params }) => books.listLinkableDigitalResources(params.id), "staff"),
  def("PUT", "books/:id/digital-access", ({ req, params, session }) => books.updateBookDigitalAccess(params.id, req, session!.id), "staff"),
  def("POST", "books/:id/digital-upload", ({ req, params, session }) => books.uploadBookDigitalFile(params.id, req, session!.id), "staff"),
  def("PUT", "books/:id", ({ req, params, session }) => books.updateBook(params.id, req, session!.id), "staff"),
  def("DELETE", "books/:id", ({ params, session }) => books.deleteBook(params.id, session!.id), "staff"),
  def("GET", "books/:id/copies", ({ params }) => books.listCopies(params.id), "staff"),
  def("POST", "copies", ({ req, session }) => books.addCopies(req, session!.id), "staff"),
  def("PATCH", "copies/:id", ({ req, params, session }) => books.updateCopy(params.id, req, session!.id), "staff"),
  def("DELETE", "copies/:id", ({ params, session }) => books.deleteCopy(params.id, session!.id), "staff"),

  // ---- circulation ----
  def("GET", "reservations", ({ q, session }) => circ.listReservations(q, session!), "user"),
  def("POST", "reservations", ({ req, session }) => circ.createReservation(req, session!), "user"),
  def("PATCH", "reservations/:id", ({ req, params, session }) => circ.updateReservation(params.id, req, session!), "user"),
  def("GET", "borrowings", ({ q, session }) => circ.listBorrowings(q, session!), "user"),
  def("POST", "borrowings", ({ req, session }) => circ.issueBook(req, session!), "staff"),
  def("POST", "borrowings/:id/return", ({ params, session }) => circ.returnBook(params.id, session!), "staff"),
  def("POST", "borrowings/:id/renew", ({ params, session }) => circ.renewBook(params.id, session!), "user"),
  def("GET", "saved-books", ({ session }) => circ.listSavedBooks(session!), "user"),
  def("POST", "saved-books", ({ req, session }) => circ.toggleSavedBook(req, session!), "user"),
  def("GET", "recently-viewed", ({ session }) => circ.listRecentlyViewed(session!), "user"),
  def("POST", "recently-viewed", ({ req, session }) => circ.recordRecentlyViewed(req, session!), "user"),
  def("DELETE", "recently-viewed/:id", ({ params, session }) => circ.deleteRecentlyViewed(params.id, session!), "user"),
  def("GET", "purchase-requests", ({ q, session }) => circ.listPurchaseRequests(q, session!), "user"),
  def("POST", "purchase-requests", ({ req, session }) => circ.createPurchaseRequest(req, session!), "user"),
  def("PATCH", "purchase-requests/:id", ({ req, params, session }) => circ.updatePurchaseRequest(params.id, req, session!), "staff"),
  def("GET", "exchanges", ({ q, session }) => circ.listExchanges(q, session!), "user"),
  def("POST", "exchanges", ({ req, session }) => circ.createExchangeRequest(req, session!), "user"),
  def("PATCH", "exchanges/:id", ({ req, params, session }) => circ.updateExchangeRequest(params.id, req, session!), "staff"),

  // ---- notifications & dashboards ----
  def("GET", "notifications", ({ session }) => circ.listNotifications(session!), "user"),
  def("POST", "notifications/:id/read", ({ params, session }) => circ.markNotificationRead(params.id, session!), "user"),
  def("POST", "notifications/read-all", ({ session }) => circ.markAllNotificationsRead(session!), "user"),
  def("GET", "student/dashboard", ({ session }) => circ.studentDashboard(session!), "user"),
  def("GET", "librarian/dashboard", ({ }) => circ.librarianDashboard(), "staff"),

  // ---- digital library ----
  def("GET", "resources", ({ q, session }) => digi.listResources(q, session), "user"),
  def("POST", "resources", ({ req, session }) => digi.createResource(req, session!), "staff"),
  def("PATCH", "resources/:id", ({ req, params, session }) => digi.updateResource(params.id, req, session!), "staff"),
  def("DELETE", "resources/:id", ({ params, session }) => digi.deleteResource(params.id, session!), "staff"),
  def("POST", "resources/:id/view", ({ params }) => digi.viewResource(params.id), "user"),
  def("GET", "saved-resources", ({ session }) => digi.listSavedResources(session!), "user"),
  def("POST", "saved-resources", ({ req, session }) => digi.toggleSavedResource(req, session!), "user"),

  // ---- question papers ----
  def("GET", "question-papers", ({ q }) => digi.listQuestionPapers(q), "user"),
  def("GET", "question-papers/analysis", ({ q }) => digi.questionPaperAnalysis(q), "user"),
  def("POST", "question-papers", ({ req, session }) => digi.createQuestionPaper(req, session!), "staff"),
  def("DELETE", "question-papers/:id", ({ params, session }) => digi.deleteQuestionPaper(params.id, session!), "staff"),

  // ---- projects ----
  def("GET", "projects", ({ q, session }) => digi.listProjects(q, session), "user"),
  def("POST", "projects", ({ req, session }) => digi.createProject(req, session!), "staff"),
  def("PATCH", "projects/:id", ({ req, params, session }) => digi.updateProject(params.id, req, session!), "staff"),
  def("DELETE", "projects/:id", ({ params, session }) => digi.deleteProject(params.id, session!), "staff"),

  // ---- admin ----
  def("GET", "users", ({ q }) => adminApi.listUsers(q), "admin"),
  def("POST", "users", ({ req, session }) => adminApi.createUser(req, session!), "admin"),
  def("PATCH", "users/:id", ({ req, params, session }) => adminApi.updateUser(params.id, req, session!), "admin"),
  def("DELETE", "users/:id", ({ params, session }) => adminApi.deleteUser(params.id, session!), "admin"),
  def("POST", "users/:id/reset-password", ({ req, params, session }) => adminApi.resetUserPassword(params.id, req, session!), "admin"),

  def("GET", "students", ({ q }) => adminApi.listStudents(q), "staff"),
  def("GET", "students/:id", ({ params }) => adminApi.getStudentDetail(params.id), "staff"),
  def("PATCH", "students/:id", ({ req, params }) => adminApi.toggleStudentActive(params.id, req), "staff"),

  def("POST", "departments", ({ req, session }) => adminApi.createDepartment(req, session!), "admin"),
  def("PUT", "departments/:id", ({ req, params, session }) => adminApi.updateDepartment(params.id, req, session!), "admin"),
  def("DELETE", "departments/:id", ({ params, session }) => adminApi.deleteDepartment(params.id, session!), "admin"),
  def("POST", "subjects", ({ req, session }) => adminApi.createSubject(req, session!), "admin"),
  def("PUT", "subjects/:id", ({ req, params, session }) => adminApi.updateSubject(params.id, req, session!), "admin"),
  def("DELETE", "subjects/:id", ({ params, session }) => adminApi.deleteSubject(params.id, session!), "admin"),

  def("GET", "settings", ({ }) => adminApi.getLibrarySettings(), "staff"),
  def("PUT", "settings", ({ req, session }) => adminApi.updateLibrarySettings(req, session!), "admin"),

  def("GET", "analytics", ({ }) => adminApi.analytics(), "staff"),
  def("GET", "audit-logs", ({ q }) => adminApi.auditLogs(q), "admin"),
  def("GET", "system/stats", ({ }) => adminApi.systemStats(), "admin"),

  // ---- knowledge corner ----
  def("GET", "knowledge-articles", ({ q, session }) => knowledge.listKnowledgeArticles(q, session), "public"),
  def("POST", "knowledge-articles/sync", ({ session }) => knowledge.syncKnowledgeNow(session!), "admin"),
  def("POST", "knowledge-articles", ({ req, session }) => knowledge.createKnowledgeArticle(req, session!), "admin"),
  def("PATCH", "knowledge-articles/:id", ({ req, params, session }) => knowledge.updateKnowledgeArticle(params.id, req, session!), "admin"),
  def("DELETE", "knowledge-articles/:id", ({ params, session }) => knowledge.deleteKnowledgeArticle(params.id, session!), "admin"),
  def("POST", "saved-knowledge-articles", ({ req, session }) => knowledge.toggleSavedKnowledgeArticle(req, session!), "user"),

  // ---- google books & csv import ----
  def("GET", "google-books/search", ({ q }) => googleBooks.searchGoogleBooks(q), "staff"),
  def("POST", "google-books/import", ({ req, session }) => googleBooks.importGoogleBooks(req, session!.id), "staff"),
  def("GET", "google-books/csv-template", () => googleBooks.csvTemplate(), "staff"),
  def("POST", "google-books/csv-preview", ({ req }) => googleBooks.previewCsvImport(req), "staff"),
  def("POST", "google-books/csv-import", ({ req, session }) => googleBooks.executeCsvImport(req, session!.id), "staff"),
]

function matchRoute(method: string, segments: string[]): { route: RouteDef; params: Record<string, string> } | null {
  for (const route of routes) {
    if (route.method !== method) continue
    const parts = route.pattern.split("/")
    if (parts.length !== segments.length) continue
    const params: Record<string, string> = {}
    let matched = true
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].startsWith(":")) {
        params[parts[i].slice(1)] = decodeURIComponent(segments[i])
      } else if (parts[i] !== segments[i]) {
        matched = false
        break
      }
    }
    if (matched) return { route, params }
  }
  return null
}

async function dispatch(req: Request, ctx: Ctx): Promise<NextResponse> {
  const { pathname } = new URL(req.url)
  const segments = pathname.split("/").filter(Boolean) // ["api", ...path]
  const path = segments.slice(1)

  // auth endpoints: /api/auth/<action>
  if (path[0] === "auth" && path.length === 2) {
    try {
      return (await handleAuth(req.method, path[1], req)) as NextResponse
    } catch (err) {
      if (err instanceof HttpError) return fail(err.message, err.status)
      console.error("[campusshelf auth]", err)
      return fail("Authentication error. Please try again.", 500)
    }
  }

  const match = matchRoute(req.method, path)
  if (!match) return fail("API endpoint not found", 404)

  const { route, params } = match
  const url = new URL(req.url)
  const q = url.searchParams

  let session: SessionUser | null = null
  if (route.auth !== "public") {
    session = await getSessionUser()
    if (!session) return fail("You must be signed in to do that.", 401)
    if (route.auth === "staff" && session.role === "STUDENT") {
      return fail("You do not have permission to perform this action.", 403)
    }
    if (route.auth === "admin" && session.role !== "ADMIN") {
      return fail("Administrator access required.", 403)
    }
  } else {
    session = await getSessionUser()
  }

  return (await handler(route.fn)({ req, params, q, session })) as NextResponse
}

export const GET = handler((req: Request, ctx: Ctx) => dispatch(req, ctx))
export const POST = handler((req: Request, ctx: Ctx) => dispatch(req, ctx))
export const PUT = handler((req: Request, ctx: Ctx) => dispatch(req, ctx))
export const PATCH = handler((req: Request, ctx: Ctx) => dispatch(req, ctx))
export const DELETE = handler((req: Request, ctx: Ctx) => dispatch(req, ctx))
