import { db } from "@/lib/db"
import { HttpError, requireRole, type SessionUser } from "../auth"
import { audit, ok, parseBody, requireEnum, requireString } from "../helpers"
import {
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_MIN_PUBLISHED_AT,
  canonicalizeUrl,
  getNextScheduledSyncIso,
  isSimilarHeadline,
  syncKnowledgeFromGNews,
} from "../knowledge-sync"

export { KNOWLEDGE_CATEGORIES }

type Q = URLSearchParams

function requireHttpUrl(raw: unknown, field: string): string {
  const s = requireString(raw, field, { max: 500 })
  try {
    const u = new URL(s)
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      throw new HttpError(422, `${field} must start with http:// or https://`)
    }
    return u.toString()
  } catch (err) {
    if (err instanceof HttpError) throw err
    throw new HttpError(422, `${field} must be a valid URL`)
  }
}

function parsePublishedAt(raw: unknown): Date {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return new Date()
  }
  const d = new Date(String(raw))
  if (Number.isNaN(d.getTime())) {
    throw new HttpError(422, "Publication date/time is invalid")
  }
  return d
}

export async function listKnowledgeArticles(q: Q, session: SessionUser | null) {
  const category = q.get("category")?.trim() || ""
  const query = q.get("query")?.trim() || ""
  const savedOnly = q.get("saved") === "true"
  const includeUnverified = q.get("includeUnverified") === "true" && session?.role === "ADMIN"

  const where: Record<string, unknown> = {}
  if (!includeUnverified) {
    where.verified = true
    where.publishedAt = { gte: KNOWLEDGE_MIN_PUBLISHED_AT }
  }
  if (category && category !== "ALL") where.category = category
  if (query) {
    where.OR = [
      { title: { contains: query } },
      { summary: { contains: query } },
      { sourceName: { contains: query } },
    ]
  }
  if (savedOnly) {
    if (!session) {
      return ok({
        items: [],
        savedIds: [],
        categories: KNOWLEDGE_CATEGORIES,
        newsApiConfigured: Boolean(process.env.GNEWS_API_KEY),
        isDev: process.env.NODE_ENV !== "production",
        lastUpdatedAt: null,
        lastAttemptAt: null,
        lastStatus: null,
        lastError: null,
        lastFetchedCount: null,
        nextScheduledAt: getNextScheduledSyncIso(),
      })
    }
    where.savedBy = { some: { userId: session.id } }
  }

  const [rawItems, savedRows, settings] = await Promise.all([
    db.knowledgeArticle.findMany({
      where,
      orderBy: [{ publishedAt: "desc" }, { isBriefing: "desc" }, { updatedAt: "desc" }],
      take: 500,
    }),
    session
      ? db.savedKnowledgeArticle.findMany({
          where: { userId: session.id },
          select: { articleId: true },
        })
      : Promise.resolve([]),
    db.librarySettings.findUnique({
      where: { id: "settings" },
      select: {
        knowledgeLastUpdatedAt: true,
        knowledgeLastAttemptAt: true,
        knowledgeLastStatus: true,
        knowledgeLastError: true,
        knowledgeLastFetchedCount: true,
      },
    }),
  ])

  // Deduplicate across the feed (preserving latest/best verified copy)
  const items: typeof rawItems = []
  const seenUrls = new Set<string>()
  for (const row of rawItems) {
    const cUrl = row.canonicalUrl || canonicalizeUrl(row.sourceUrl)
    if (seenUrls.has(cUrl)) continue
    if (items.some((kept) => isSimilarHeadline(row.title, kept.title, row.summary, kept.summary))) continue
    seenUrls.add(cUrl)
    items.push(row)
  }

  return ok({
    items,
    savedIds: savedRows.map((r) => r.articleId),
    categories: KNOWLEDGE_CATEGORIES,
    newsApiConfigured: Boolean(process.env.GNEWS_API_KEY),
    isDev: process.env.NODE_ENV !== "production",
    lastUpdatedAt: settings?.knowledgeLastUpdatedAt ?? null,
    lastAttemptAt: settings?.knowledgeLastAttemptAt ?? null,
    lastStatus: settings?.knowledgeLastStatus ?? null,
    lastError: settings?.knowledgeLastError ?? null,
    lastFetchedCount: settings?.knowledgeLastFetchedCount ?? null,
    nextScheduledAt: getNextScheduledSyncIso(),
  })
}

export async function syncKnowledgeNow(session: SessionUser) {
  await requireRole("ADMIN")
  const result = await syncKnowledgeFromGNews()
  await audit(session.id, "KNOWLEDGE_SYNC", `Triggered GNews sync (inserted=${result.inserted})`)
  return ok(result)
}

export async function createKnowledgeArticle(req: Request, session: SessionUser) {
  await requireRole("ADMIN")
  const body = await parseBody(req)
  const title = requireString(body.title, "Article title", { min: 4, max: 200 })
  const summary = requireString(body.summary, "Short summary", { min: 10, max: 800 })
  const category = requireEnum(body.category, "Category", KNOWLEDGE_CATEGORIES)
  const sourceName = requireString(body.sourceName, "Publisher / source name", { min: 2, max: 100 })
  const sourceUrl = requireHttpUrl(body.sourceUrl, "Original article URL")
  const publishedAt = parsePublishedAt(body.publishedAt)
  const isBriefing = Boolean(body.isBriefing)
  const verified = body.verified === undefined ? true : Boolean(body.verified)
  const imageUrl = typeof body.imageUrl === "string" && body.imageUrl.trim() ? requireHttpUrl(body.imageUrl, "Thumbnail URL") : null

  const article = await db.knowledgeArticle.create({
    data: {
      title,
      summary,
      category,
      sourceName,
      sourceUrl,
      canonicalUrl: canonicalizeUrl(sourceUrl),
      imageUrl,
      publishedAt,
      isBriefing,
      verified,
      createdById: session.id,
    },
  })
  await audit(session.id, "KNOWLEDGE_CREATE", `Added Knowledge Corner article: ${title}`)
  return ok({ article }, 201)
}

export async function updateKnowledgeArticle(id: string, req: Request, session: SessionUser) {
  await requireRole("ADMIN")
  const existing = await db.knowledgeArticle.findUnique({ where: { id } })
  if (!existing) throw new HttpError(404, "Article not found")
  const body = await parseBody(req)
  const data: Record<string, unknown> = {}

  if (body.title !== undefined) data.title = requireString(body.title, "Article title", { min: 4, max: 200 })
  if (body.summary !== undefined) data.summary = requireString(body.summary, "Short summary", { min: 10, max: 800 })
  if (body.category !== undefined) data.category = requireEnum(body.category, "Category", KNOWLEDGE_CATEGORIES)
  if (body.sourceName !== undefined) data.sourceName = requireString(body.sourceName, "Publisher / source name", { min: 2, max: 100 })
  if (body.sourceUrl !== undefined) {
    const url = requireHttpUrl(body.sourceUrl, "Original article URL")
    data.sourceUrl = url
    data.canonicalUrl = canonicalizeUrl(url)
  }
  if (body.publishedAt !== undefined) data.publishedAt = parsePublishedAt(body.publishedAt)
  if (typeof body.isBriefing === "boolean") data.isBriefing = body.isBriefing
  if (typeof body.verified === "boolean") data.verified = body.verified

  const article = await db.knowledgeArticle.update({ where: { id }, data })
  await audit(session.id, "KNOWLEDGE_UPDATE", `Updated Knowledge Corner article: ${article.title}`)
  return ok({ article })
}

export async function deleteKnowledgeArticle(id: string, session: SessionUser) {
  await requireRole("ADMIN")
  const existing = await db.knowledgeArticle.findUnique({ where: { id } })
  if (!existing) throw new HttpError(404, "Article not found")
  await db.knowledgeArticle.delete({ where: { id } })
  await audit(session.id, "KNOWLEDGE_DELETE", `Deleted Knowledge Corner article: ${existing.title}`)
  return ok({ success: true })
}

export async function toggleSavedKnowledgeArticle(req: Request, session: SessionUser) {
  const body = await parseBody(req)
  const articleId = requireString(body.articleId, "Article ID")
  const article = await db.knowledgeArticle.findUnique({ where: { id: articleId } })
  if (!article) throw new HttpError(404, "Article not found")

  const existing = await db.savedKnowledgeArticle.findUnique({
    where: { userId_articleId: { userId: session.id, articleId } },
  })
  if (existing) {
    await db.savedKnowledgeArticle.delete({ where: { id: existing.id } })
    return ok({ saved: false })
  }
  await db.savedKnowledgeArticle.create({
    data: { userId: session.id, articleId },
  })
  return ok({ saved: true }, 201)
}
