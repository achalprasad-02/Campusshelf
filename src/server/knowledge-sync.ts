import { db } from "@/lib/db"

export const KNOWLEDGE_CATEGORIES = [
  "National",
  "International",
  "Science & Technology",
  "Education",
  "Environment & Innovation",
] as const

export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number]

// Cutoff: 8 December 2026 00:00:00 Asia/Kolkata (+05:30)
export const KNOWLEDGE_MIN_PUBLISHED_AT = new Date("2026-12-08T00:00:00+05:30")

const GNEWS_BASE = "https://gnews.io/api/v4"

type CategoryQuerySpec = {
  category: KnowledgeCategory
  endpoint: "top-headlines" | "search"
  params: Record<string, string>
}

const CATEGORY_SPECS: CategoryQuerySpec[] = [
  {
    category: "National",
    endpoint: "top-headlines",
    params: { category: "nation", country: "in", lang: "en", max: "10" },
  },
  {
    category: "International",
    endpoint: "top-headlines",
    params: { category: "world", lang: "en", max: "10" },
  },
  {
    category: "Science & Technology",
    endpoint: "search",
    params: {
      q: '"artificial intelligence" OR "space research" OR "scientific discovery" OR technology',
      lang: "en",
      max: "10",
      sortby: "publishedAt",
    },
  },
  {
    category: "Education",
    endpoint: "search",
    params: {
      q: '"education policy" OR scholarship OR university OR "academic research" OR examination',
      lang: "en",
      max: "10",
      sortby: "publishedAt",
    },
  },
  {
    category: "Environment & Innovation",
    endpoint: "search",
    params: {
      q: 'climate OR "renewable energy" OR sustainability OR "environmental research"',
      lang: "en",
      max: "10",
      sortby: "publishedAt",
    },
  },
]

const GNEWS_FREE_DELAY_MS = 12 * 60 * 60 * 1000
const GNEWS_ROLLING_LOOKBACK_MS = 48 * 60 * 60 * 1000

/**
 * Computes the GNews Free-plan eligible UTC window:
 * - `to`: current UTC minus 12 hours (respecting GNews Free-plan delay)
 * - `from`: max(2026-12-08 00:00 IST, to - 48h) so once-daily runs recover
 *   all newly-eligible stories without gaps or invalid `from > to` ranges.
 */
export function computeEligibleGNewsWindow(nowUtc = new Date()): {
  valid: boolean
  from: Date
  to: Date
} {
  const to = new Date(nowUtc.getTime() - GNEWS_FREE_DELAY_MS)
  const rollingStart = new Date(to.getTime() - GNEWS_ROLLING_LOOKBACK_MS)
  const from =
    rollingStart < KNOWLEDGE_MIN_PUBLISHED_AT ? KNOWLEDGE_MIN_PUBLISHED_AT : rollingStart
  return { valid: from < to, from, to }
}

export function getNextScheduledSyncIso(nowUtc = new Date()): string {
  const next = new Date(
    Date.UTC(
      nowUtc.getUTCFullYear(),
      nowUtc.getUTCMonth(),
      nowUtc.getUTCDate(),
      0,
      30,
      0,
      0,
    ),
  )
  if (next.getTime() <= nowUtc.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1)
  }
  return next.toISOString()
}

export function canonicalizeUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim())
    const dropPrefixes = ["utm_", "fbclid", "gclid", "mc_", "ref"]
    for (const key of [...u.searchParams.keys()]) {
      if (dropPrefixes.some((p) => key.toLowerCase().startsWith(p))) {
        u.searchParams.delete(key)
      }
    }
    u.hash = ""
    const pathname = u.pathname.replace(/\/+$/, "") || "/"
    return `${u.protocol}//${u.host.toLowerCase()}${pathname}${u.search}`
  } catch {
    return rawUrl.trim()
  }
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s+[-|–—]\s+[^-|–—]{2,40}$/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

const DEDUPE_STOP = new Set([
  "the", "a", "an", "and", "or", "in", "on", "at", "to", "for", "of", "with", "by", "from", "as",
  "is", "are", "was", "were", "be", "been", "being", "after", "amid", "over", "into", "new", "says",
  "live", "update", "updates", "report", "reports",
])

function significantWords(text: string): Set<string> {
  const words = normalizeTitleKey(text)
    .split(" ")
    .filter((w) => w.length >= 3 && !DEDUPE_STOP.has(w))
  return new Set(words)
}

export function isSimilarHeadline(aTitle: string, bTitle: string, aDesc = "", bDesc = ""): boolean {
  const na = normalizeTitleKey(aTitle)
  const nb = normalizeTitleKey(bTitle)
  if (!na || !nb) return false
  if (na === nb) return true

  const wa = significantWords(aTitle)
  const wb = significantWords(bTitle)
  if (wa.size >= 4 && wb.size >= 4) {
    let shared = 0
    for (const w of wa) if (wb.has(w)) shared++
    const minSize = Math.min(wa.size, wb.size)
    const unionSize = wa.size + wb.size - shared
    if (shared >= 4 && (shared / minSize >= 0.72 || shared / unionSize >= 0.6)) {
      return true
    }
  }

  if (aDesc && bDesc) {
    const da = significantWords(`${aTitle} ${aDesc}`)
    const dbSet = significantWords(`${bTitle} ${bDesc}`)
    if (da.size >= 6 && dbSet.size >= 6) {
      let shared = 0
      for (const w of da) if (dbSet.has(w)) shared++
      const unionSize = da.size + dbSet.size - shared
      if (shared >= 7 && shared / unionSize >= 0.62) return true
    }
  }
  return false
}

type GNewsArticle = {
  title?: string
  description?: string
  url?: string
  image?: string | null
  publishedAt?: string
  source?: { name?: string; url?: string }
}

async function fetchWithRetry(url: string, attempts = 3): Promise<{ articles?: GNewsArticle[] }> {
  let lastErr: Error | null = null
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { cache: "no-store" })
      if (res.status === 429 || res.status >= 500) {
        const waitMs = 1000 * Math.pow(2, i)
        await new Promise((r) => setTimeout(r, waitMs))
        lastErr = new Error(`GNews temporary error HTTP ${res.status}`)
        continue
      }
      if (!res.ok) {
        const body = await res.text().catch(() => "")
        throw new Error(`GNews HTTP ${res.status}: ${body.slice(0, 200)}`)
      }
      return (await res.json()) as { articles?: GNewsArticle[] }
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err))
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, i)))
      }
    }
  }
  throw lastErr ?? new Error("GNews fetch failed")
}

export type SyncResult = {
  ok: boolean
  configured: boolean
  status: "SUCCESS" | "PARTIAL" | "FAILED" | "UNCONFIGURED"
  inserted: number
  skippedOld: number
  skippedDuplicate: number
  errors: string[]
  lastUpdatedAt?: string
  lastAttemptAt: string
  windowFrom?: string
  windowTo?: string
}

export async function syncKnowledgeFromGNews(): Promise<SyncResult> {
  const nowUtc = new Date()
  const nowIso = nowUtc.toISOString()
  const apiKey = process.env.GNEWS_API_KEY?.trim()
  if (!apiKey) {
    const errMsg = "GNEWS_API_KEY is not configured in server environment variables."
    await db.librarySettings
      .upsert({
        where: { id: "settings" },
        update: {
          knowledgeLastAttemptAt: nowUtc,
          knowledgeLastStatus: "UNCONFIGURED",
          knowledgeLastError: errMsg,
          knowledgeLastFetchedCount: 0,
        },
        create: {
          id: "settings",
          knowledgeLastAttemptAt: nowUtc,
          knowledgeLastStatus: "UNCONFIGURED",
          knowledgeLastError: errMsg,
          knowledgeLastFetchedCount: 0,
        },
      })
      .catch(() => undefined)
    return {
      ok: false,
      configured: false,
      status: "UNCONFIGURED",
      inserted: 0,
      skippedOld: 0,
      skippedDuplicate: 0,
      errors: [errMsg],
      lastAttemptAt: nowIso,
    }
  }

  const window = computeEligibleGNewsWindow(nowUtc)
  if (!window.valid) {
    const errMsg = "No eligible GNews 12-hour delayed window yet after archive start date."
    await db.librarySettings
      .upsert({
        where: { id: "settings" },
        update: {
          knowledgeLastAttemptAt: nowUtc,
          knowledgeLastStatus: "FAILED",
          knowledgeLastError: errMsg,
          knowledgeLastFetchedCount: 0,
          knowledgeLastWindowFrom: window.from,
          knowledgeLastWindowTo: window.to,
        },
        create: {
          id: "settings",
          knowledgeLastAttemptAt: nowUtc,
          knowledgeLastStatus: "FAILED",
          knowledgeLastError: errMsg,
          knowledgeLastFetchedCount: 0,
          knowledgeLastWindowFrom: window.from,
          knowledgeLastWindowTo: window.to,
        },
      })
      .catch(() => undefined)
    return {
      ok: false,
      configured: true,
      status: "FAILED",
      inserted: 0,
      skippedOld: 0,
      skippedDuplicate: 0,
      errors: [errMsg],
      lastAttemptAt: nowIso,
      windowFrom: window.from.toISOString(),
      windowTo: window.to.toISOString(),
    }
  }

  let inserted = 0
  let skippedOld = 0
  let skippedDuplicate = 0
  const errors: string[] = []
  let anySucceeded = false

  // Pre-load existing canonical URLs & headlines/summaries to prevent cross-fetch & cross-source duplicates
  const existing = await db.knowledgeArticle.findMany({
    select: { canonicalUrl: true, sourceUrl: true, title: true, summary: true },
  })
  const seenUrls = new Set<string>()
  const seenStories: { title: string; summary: string }[] = []
  for (const row of existing) {
    seenUrls.add(row.canonicalUrl || canonicalizeUrl(row.sourceUrl))
    seenStories.push({ title: row.title, summary: row.summary })
  }

  const fromIso = window.from.toISOString()
  const toIso = window.to.toISOString()

  for (let idx = 0; idx < CATEGORY_SPECS.length; idx++) {
    const spec = CATEGORY_SPECS[idx]
    // Respect GNews free-tier rate limit (~1 req/sec)
    if (idx > 0) await new Promise((r) => setTimeout(r, 1100))

    const qs = new URLSearchParams({
      ...spec.params,
      from: fromIso,
      to: toIso,
      apikey: apiKey,
    })
    const url = `${GNEWS_BASE}/${spec.endpoint}?${qs.toString()}`

    try {
      const payload = await fetchWithRetry(url, 3)
      anySucceeded = true
      const articles = payload.articles ?? []
      let markedBriefingForCat = false

      for (const item of articles) {
        const title = item.title?.trim()
        const sourceUrl = item.url?.trim()
        const sourceName = item.source?.name?.trim()
        const summary = item.description?.trim()
        const pubRaw = item.publishedAt?.trim()
        if (!title || !sourceUrl || !sourceName || !summary || !pubRaw) continue

        const publishedAt = new Date(pubRaw)
        if (
          Number.isNaN(publishedAt.getTime()) ||
          publishedAt < KNOWLEDGE_MIN_PUBLISHED_AT ||
          publishedAt > nowUtc
        ) {
          skippedOld++
          continue
        }

        const canonicalUrl = canonicalizeUrl(sourceUrl)
        if (
          seenUrls.has(canonicalUrl) ||
          seenStories.some((s) => isSimilarHeadline(title, s.title, summary, s.summary))
        ) {
          skippedDuplicate++
          continue
        }

        const imageUrl =
          item.image && (item.image.startsWith("https://") || item.image.startsWith("http://"))
            ? item.image
            : null

        await db.knowledgeArticle.create({
          data: {
            title: title.slice(0, 200),
            summary: summary.slice(0, 800),
            category: spec.category,
            sourceName: sourceName.slice(0, 100),
            sourceUrl,
            canonicalUrl,
            imageUrl,
            publishedAt,
            isBriefing: !markedBriefingForCat,
            verified: true,
          },
        })
        markedBriefingForCat = true
        seenUrls.add(canonicalUrl)
        seenStories.push({ title, summary })
        inserted++
      }
    } catch (err) {
      errors.push(`${spec.category}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const status: SyncResult["status"] =
    anySucceeded && errors.length === 0
      ? "SUCCESS"
      : anySucceeded
        ? "PARTIAL"
        : "FAILED"
  const errSummary = errors.length > 0 ? errors.join(" | ").slice(0, 500) : null

  let lastUpdatedAt: string | undefined
  if (anySucceeded) {
    lastUpdatedAt = nowIso
    await db.librarySettings.upsert({
      where: { id: "settings" },
      update: {
        knowledgeLastUpdatedAt: nowUtc,
        knowledgeLastAttemptAt: nowUtc,
        knowledgeLastStatus: status,
        knowledgeLastError: errSummary,
        knowledgeLastFetchedCount: inserted,
        knowledgeLastWindowFrom: window.from,
        knowledgeLastWindowTo: window.to,
      },
      create: {
        id: "settings",
        knowledgeLastUpdatedAt: nowUtc,
        knowledgeLastAttemptAt: nowUtc,
        knowledgeLastStatus: status,
        knowledgeLastError: errSummary,
        knowledgeLastFetchedCount: inserted,
        knowledgeLastWindowFrom: window.from,
        knowledgeLastWindowTo: window.to,
      },
    })
  } else {
    await db.librarySettings.upsert({
      where: { id: "settings" },
      update: {
        knowledgeLastAttemptAt: nowUtc,
        knowledgeLastStatus: "FAILED",
        knowledgeLastError: errSummary,
        knowledgeLastFetchedCount: 0,
        knowledgeLastWindowFrom: window.from,
        knowledgeLastWindowTo: window.to,
      },
      create: {
        id: "settings",
        knowledgeLastAttemptAt: nowUtc,
        knowledgeLastStatus: "FAILED",
        knowledgeLastError: errSummary,
        knowledgeLastFetchedCount: 0,
        knowledgeLastWindowFrom: window.from,
        knowledgeLastWindowTo: window.to,
      },
    })
  }

  return {
    ok: status === "SUCCESS" || status === "PARTIAL",
    configured: true,
    status,
    inserted,
    skippedOld,
    skippedDuplicate,
    errors,
    lastUpdatedAt,
    lastAttemptAt: nowIso,
    windowFrom: fromIso,
    windowTo: toIso,
  }
}
