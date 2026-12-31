import { db } from "@/lib/db"
import { ok } from "../helpers"

type Q = URLSearchParams

export type ArchiveDepartment = {
  code: string
  label: string
  short: string
}

/**
 * Departments used by the Project Archive gallery.
 * Codes are the canonical identifiers stored in the database; `label`
 * is the readable name shown in filter dropdowns and `short` is the
 * compact form used on project cards and badges.
 */
export const ARCHIVE_DEPARTMENTS: ArchiveDepartment[] = [
  { code: "cse", label: "Computer Science and Engineering", short: "CSE" },
  { code: "aiml", label: "Artificial Intelligence and Machine Learning", short: "AI & ML" },
  { code: "ece", label: "Electronics and Communication Engineering", short: "ECE" },
  { code: "eee", label: "Electrical and Electronics Engineering", short: "EEE" },
  { code: "civil", label: "Civil Engineering", short: "Civil" },
  { code: "mechanical", label: "Mechanical Engineering", short: "Mechanical" },
  { code: "mca", label: "MCA / Other Computing", short: "MCA / Computing" },
  { code: "interdisciplinary", label: "Interdisciplinary", short: "Interdisciplinary" },
]

const DEPT_CODES = ARCHIVE_DEPARTMENTS.map((d) => d.code)

/**
 * Common aliases accepted for department filters. Everything is matched
 * case-insensitively after trimming, so "AIML", "AI & ML", "CSE",
 * "Computer Science", "Electronics" and legacy uppercase codes ("CIVIL",
 * "ME") all resolve to the canonical identifiers.
 */
const DEPT_ALIASES: Record<string, string> = {
  cse: "cse",
  "computer science": "cse",
  "computer science and engineering": "cse",
  "computer science & engineering": "cse",
  aiml: "aiml",
  "ai & ml": "aiml",
  "ai and ml": "aiml",
  "ai/ml": "aiml",
  "artificial intelligence": "aiml",
  "artificial intelligence and machine learning": "aiml",
  "artificial intelligence & machine learning": "aiml",
  ece: "ece",
  electronics: "ece",
  "electronics and communication": "ece",
  "electronics and communication engineering": "ece",
  "electronics and telecommunication engineering": "ece",
  eee: "eee",
  electrical: "eee",
  "electrical and electronics engineering": "eee",
  "electrical engineering": "eee",
  civil: "civil",
  "civil engineering": "civil",
  mechanical: "mechanical",
  mech: "mechanical",
  me: "mechanical",
  "mechanical engineering": "mechanical",
  mca: "mca",
  "mca / computing": "mca",
  "mca / other computing": "mca",
  "other computing": "mca",
  "master of computer applications": "mca",
  interdisciplinary: "interdisciplinary",
  "interdisciplinary / department not specified": "interdisciplinary",
  "department not specified": "interdisciplinary",
}

function normalizeDepartment(raw: string | null): string | null {
  if (!raw) return null
  const key = raw.trim().toLowerCase()
  if (!key || key === "all") return null
  const alias = DEPT_ALIASES[key]
  return alias && DEPT_CODES.includes(alias) ? alias : null
}

/* ---------------- Academic-year normalisation ---------------- */

export const CANONICAL_YEARS = [
  "2020–21",
  "2021–22",
  "2022–23",
  "2023–24",
  "2024–25",
  "2025–26",
  "2026–27",
] as const

export const YEAR_NOT_SPECIFIED = "Year Not Specified"

/**
 * Normalises academic-year spellings into the canonical en-dash form.
 * "2024/2025", "2024-2025", "2024–2025", "2024-25" and "2024–25" all
 * become "2024–25". Values that are not a single academic year (e.g.
 * multi-year periods such as "2022–2026") are kept verbatim — nothing
 * is ever inferred from upload or commit dates.
 */
export function normalizeAcademicYear(raw: string | null): string | null {
  if (!raw) return null
  const v = raw.trim()
  if (!v || v === "ALL") return null
  if (/year\s*not\s*specified/i.test(v)) return YEAR_NOT_SPECIFIED
  const m = v.match(/^(20\d{2})\s*[-–—/]\s*(\d{2}|\d{4})$/)
  if (m) {
    const endFull = m[2].length === 2 ? `20${m[2]}` : m[2]
    const candidate = `${m[1]}–${endFull.slice(2)}`
    if ((CANONICAL_YEARS as readonly string[]).includes(candidate)) return candidate
    return v // not a canonical single academic year — keep the source-verbatim value
  }
  return v
}

/** Leading four-digit year of a stored value, when present. */
function startYear(y: string): number | null {
  const m = y.match(/(20\d{2})/)
  return m ? parseInt(m[1], 10) : null
}

/**
 * Related-project ranking: prefer records whose academic year is not
 * specified, then those from the nearest available academic year.
 */
function relatedSortKey(p: { academicYear: string }, selectedYear: string): [number, number, string] {
  const unspecified = p.academicYear === YEAR_NOT_SPECIFIED ? 0 : 1
  const selStart = startYear(selectedYear)
  const pStart = startYear(p.academicYear)
  const distance =
    selectedYear === YEAR_NOT_SPECIFIED || selStart === null
      ? 0
      : pStart === null
        ? Number.MAX_SAFE_INTEGER
        : Math.abs(pStart - selStart)
  return [unspecified, distance, p.academicYear]
}

/**
 * Disciplines considered technically related for cross-disciplinary
 * fallback, e.g. an IoT project may be relevant to both ECE and EEE,
 * a computer-vision project to both CSE and AI & ML.
 */
const RELATED_DEPTS: Record<string, string[]> = {
  cse: ["aiml", "mca", "ece"],
  aiml: ["cse", "mca", "ece"],
  ece: ["cse", "eee", "aiml"],
  eee: ["ece", "mechanical"],
  civil: ["mechanical", "cse"],
  mechanical: ["eee", "civil"],
  mca: ["cse", "aiml"],
  interdisciplinary: ["cse", "aiml", "ece", "eee", "civil", "mechanical"],
}

export type MatchType = "exact" | "related" | "cross"

export type ArchiveProjectDto = {
  id: string
  title: string
  summary: string
  departments: string[]
  academicYear: string
  technologies: string[]
  creators: string | null
  institution: string | null
  originalDepartment: string | null
  status: string | null
  eventYear: string | null
  verificationStatus: string
  sourceLabel: string
  sourceUrl: string
  notes: string | null
  matchType: MatchType | null
}

/** Legacy/uppercase department codes → canonical codes, applied defensively on read. */
function normalizeStoredDepartments(values: unknown): string[] {
  if (!Array.isArray(values)) return []
  const codes = values
    .map((v) => (typeof v === "string" ? normalizeDepartment(v) : null))
    .filter((v): v is string => v !== null)
  return [...new Set(codes)]
}

export async function listArchiveProjects(q: Q) {
  const dept = normalizeDepartment(q.get("department"))
  const year = normalizeAcademicYear(q.get("academicYear"))

  const rows = await db.archiveProject.findMany({
    orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
  })

  const items: ArchiveProjectDto[] = rows
    .map((p) => {
      let departments: string[] = []
      try {
        departments = normalizeStoredDepartments(JSON.parse(p.departmentsJson))
      } catch {
        departments = []
      }
      return {
        id: p.id,
        title: p.title,
        summary: p.summary,
        departments,
        // stored years were written through the same normaliser at seed time
        academicYear: normalizeAcademicYear(p.academicYear) ?? p.academicYear,
        technologies: p.technologies.split(",").map((t) => t.trim()).filter(Boolean),
        creators: p.creators,
        institution: p.institution,
        originalDepartment: p.originalDepartment ?? null,
        status: p.status,
        eventYear: p.eventYear ?? null,
        verificationStatus: p.verificationStatus,
        sourceLabel: p.sourceLabel,
        sourceUrl: p.sourceUrl,
        notes: p.notes,
        matchType: null as MatchType | null,
      }
    })
    .sort((a, b) => a.departments.join(",").localeCompare(b.departments.join(",")) || a.title.localeCompare(b.title))

  const matchesFilters = (p: ArchiveProjectDto) =>
    (!dept || p.departments.includes(dept)) && (!year || p.academicYear === year)

  const exact = items.filter(matchesFilters)

  // Fallback picker: same-department related projects first (Year Not
  // Specified preferred, then nearest academic year), then related
  // technical disciplines as cross-disciplinary references.
  const pickRelated = (excludeIds: Set<string>, count: number): ArchiveProjectDto[] => {
    const result: ArchiveProjectDto[] = []
    if (!dept) {
      // Year-only fallback: prefer undated records, then nearest years.
      const pool = items
        .filter((p) => !excludeIds.has(p.id) && p.academicYear !== year)
        .sort((a, b) => {
          const [ua, da] = relatedSortKey(a, year ?? YEAR_NOT_SPECIFIED)
          const [ub, db] = relatedSortKey(b, year ?? YEAR_NOT_SPECIFIED)
          return ua - ub || da - db || a.title.localeCompare(b.title)
        })
      for (const p of pool) {
        if (result.length >= count) break
        result.push({ ...p, matchType: "related" })
      }
      return result
    }

    const sameDept = items
      .filter((p) => !excludeIds.has(p.id) && p.departments.includes(dept) && !matchesFilters(p))
      .sort((a, b) => {
        const [ua, da, ya] = relatedSortKey(a, year ?? YEAR_NOT_SPECIFIED)
        const [ub, db, yb] = relatedSortKey(b, year ?? YEAR_NOT_SPECIFIED)
        return ua - ub || da - db || ya.localeCompare(yb) || a.title.localeCompare(b.title)
      })
    for (const p of sameDept) {
      if (result.length >= count) break
      result.push({ ...p, matchType: "related" })
    }

    if (result.length < count) {
      const relatedCodes = RELATED_DEPTS[dept] ?? []
      const cross = items
        .filter(
          (p) =>
            !excludeIds.has(p.id) &&
            !result.some((r) => r.id === p.id) &&
            !p.departments.includes(dept) &&
            p.departments.some((d) => relatedCodes.includes(d)),
        )
        .sort((a, b) => {
          const ay = year && a.academicYear === year ? 0 : a.academicYear === YEAR_NOT_SPECIFIED ? 1 : 2
          const by = year && b.academicYear === year ? 0 : b.academicYear === YEAR_NOT_SPECIFIED ? 1 : 2
          return ay - by || a.title.localeCompare(b.title)
        })
      for (const p of cross) {
        if (result.length >= count) break
        result.push({ ...p, matchType: "cross" })
      }
    }
    return result
  }

  let displayed: ArchiveProjectDto[]

  if (dept && year) {
    // Both filters: never leave the student with an empty archive.
    // Priority 1 — exact matches; Priority 2 — same-department related;
    // Priority 3 — cross-disciplinary references. Max two cards.
    if (exact.length >= 2) {
      displayed = exact.slice(0, 2).map((p) => ({ ...p, matchType: "exact" as const }))
    } else if (exact.length === 1) {
      displayed = [{ ...exact[0], matchType: "exact" as const }, ...pickRelated(new Set([exact[0].id]), 1)]
    } else {
      displayed = pickRelated(new Set(), 2)
    }
  } else if (dept || year) {
    // Single filter: show all exact matches; if a year selection has no
    // exact matches, transparently fall back to related references.
    displayed = exact.length > 0 ? exact : pickRelated(new Set(), 2)
  } else {
    // No filters: the whole gallery.
    displayed = items
  }

  const fallbackUsed = displayed.some((p) => p.matchType === "related" || p.matchType === "cross")

  return ok({
    items: displayed,
    total: rows.length,
    departments: ARCHIVE_DEPARTMENTS,
    exactCount: exact.length,
    fallbackUsed,
    filtered: Boolean(dept || year),
  })
}
