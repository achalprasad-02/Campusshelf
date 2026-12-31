// CampusShelf domain constants & validators (SQLite has no enums — these are the single source of truth)

export const ROLES = ["STUDENT", "LIBRARIAN", "ADMIN"] as const
export type Role = (typeof ROLES)[number]

export const COPY_STATUSES = ["AVAILABLE", "ISSUED", "RESERVED", "DAMAGED", "LOST"] as const
export const BORROW_STATUSES = ["ACTIVE", "RETURNED"] as const
export const RESERVATION_STATUSES = ["PENDING", "APPROVED", "READY", "FULFILLED", "REJECTED", "CANCELLED"] as const
export const REQUEST_STATUSES = ["PENDING", "APPROVED", "REJECTED", "COMPLETED"] as const
export const RESOURCE_STATUSES = ["PENDING", "APPROVED", "REJECTED", "ARCHIVED"] as const
export const RESOURCE_TYPES = [
  "NOTES", "EBOOK", "PDF", "PPT", "LAB_MANUAL", "FORMULA_SHEET", "ASSIGNMENT", "QUESTION_PAPER", "REFERENCE_LINK", "PROJECT_DOC", "JOURNAL", "SYLLABUS",
] as const
export const PROJECT_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const
export const NOTIFICATION_TYPES = ["INFO", "SUCCESS", "WARNING", "DUE_APPROACHING", "OVERDUE"] as const
export const EXAM_TYPES = ["FINAL", "MODEL", "INTERNAL"] as const

// ---- provenance & verification labels (real-data integration) ----
export const SOURCE_LABELS: Record<string, string> = {
  VTU_OFFICIAL: "VTU – Official University Source",
  VTU_ADDA: "VTU Adda – Independent Academic Resource",
  PUBLISHER: "Publisher Source",
  COLLEGE_LIBRARY: "College Library Record",
  DEMO_INVENTORY: "Demo Inventory",
}

export const DIGITAL_STATUSES = ["READ_ONLINE", "ACCESS_VIA_PUBLISHER", "SOFT_COPY_NOT_AVAILABLE", "DIGITAL_ACCESS_RESTRICTED"] as const

export const DIGITAL_STATUS_INFO: Record<string, { label: string; hint: string }> = {
  READ_ONLINE: { label: "Read Online", hint: "A legal open-access copy is available online from the linked source." },
  ACCESS_VIA_PUBLISHER: { label: "Access via Publisher", hint: "Opens the publisher's legitimate access page. A subscription or purchase may be required — it is stated on the page." },
  SOFT_COPY_NOT_AVAILABLE: { label: "Soft Copy Not Available", hint: "This title is currently listed as a physical library resource. Check physical book availability or request a copy from the library." },
  DIGITAL_ACCESS_RESTRICTED: { label: "Digital Access Restricted", hint: "Digital access requires institutional or publisher permission. The library does not link unauthorised copies." },
}

export const QP_CATEGORY_LABELS: Record<string, string> = {
  FINAL: "Previous Examination Papers",
  MODEL: "VTU Model Question Papers",
  INTERNAL: "College Internal Examination Papers",
}

export const VERIFICATION_LABELS: Record<string, { label: string; tone: "ok" | "warn" | "danger" }> = {
  VERIFIED: { label: "Link verified", tone: "ok" },
  OFFICIAL_LINK_BROKEN: { label: "Official link currently unavailable", tone: "danger" },
  NEEDS_VERIFICATION: { label: "Needs verification", tone: "warn" },
  UNVERIFIED: { label: "Unverified", tone: "warn" },
}

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  EXTERNAL_PDF: "Direct PDF",
  EXTERNAL_PAGE: "External page",
  FOLDER_PAGE: "Archive folder",
  RESTRICTED: "Restricted resource",
  MISSING: "Missing resource",
}

export const RESOURCE_TYPE_LABELS: Record<string, string> = {
  NOTES: "Study Notes",
  EBOOK: "Open Access E-Book",
  PDF: "Official Document (PDF)",
  PPT: "Presentation",
  LAB_MANUAL: "Lab Manual",
  FORMULA_SHEET: "Formula Sheet",
  ASSIGNMENT: "Assignment / Tutorial",
  QUESTION_PAPER: "Question Paper",
  REFERENCE_LINK: "Reference Link",
  PROJECT_DOC: "Project Documentation",
  JOURNAL: "Journal / Article",
  SYLLABUS: "Syllabus Document",
}

export function isOneOf<T extends readonly string[]>(value: unknown, allowed: T): value is T[number] {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
}

export function daysBetween(a: Date, b: Date): number {
  return Math.ceil((a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24))
}
