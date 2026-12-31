"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, BookOpen, Bookmark, Calendar, CheckCircle2, CircleAlert,
  Clock, Download, ExternalLink, FileText, FileX, GraduationCap, Inbox, Loader2, Lock,
  Presentation, Puzzle, ScrollText, Search, ShieldCheck, Sigma, ClipboardList,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useApp } from "./context";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/* ============ Shared Back button ============
   One identical Back control for every internal page: a small left-arrow
   icon, the word "Back", deep teal text and a subtle hover — a compact
   ghost button with no oversized container. Pages supply their own
   destination; the position is always top-left, above the page title. */
export function BackButton({ onClick, className = "" }: { onClick: () => void; className?: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label="Back"
      className={`-ml-1.5 h-8 shrink-0 px-2 text-sm font-medium text-teal-deep hover:bg-teal-tint hover:text-teal-deep ${className}`}
      onClick={onClick}
    >
      <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
      Back
    </Button>
  );
}

/* ============ Shared public page header ============
   ONE identical header design for the four public archive pages
   (Explore Books, Digital Library, Question Papers, Project Archive):
   a small Back control at the top-left, the page title in deep teal on
   the light mist page background, an optional short subtitle, and a
   subtle hairline divider — same size, weight, alignment and spacing
   everywhere. No banners, patterns or decorative captions.
   Page-specific controls (e.g. a search field) may be passed via
   `aside`: right of the title on desktop, below it on mobile. */
export function PageHeader({
  title,
  subtitle,
  onBack,
  aside,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  aside?: ReactNode;
}) {
  return (
    <header className="border-b border-teal-deep/10">
      <div className="mx-auto max-w-7xl px-4 pb-5 pt-5 sm:px-6 sm:pb-6 sm:pt-6">
        <BackButton onClick={onBack} className="mb-2" />
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <h1 className="font-display text-[1.7rem] font-bold leading-tight text-teal-deep sm:text-3xl">
              {title}
            </h1>
            {subtitle ? <p className="mt-1.5 text-sm text-ink-soft">{subtitle}</p> : null}
          </div>
          {aside ? <div className="w-full lg:w-80 lg:shrink-0">{aside}</div> : null}
        </div>
      </div>
    </header>
  );
}

/* ============ API helper ============ */

export async function api<T = unknown>(path: string, options?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = options || {};
  const res = await fetch(`/api/${path}`, {
    ...rest,
    headers: {
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(rest.headers || {}),
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    cache: "no-store",
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // no body
  }
  if (!res.ok) {
    const message =
      data && typeof data === "object" && "error" in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

/** Simple async data hook with loading / error / refetch. */
export function useAsyncData<T>(fetcher: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const result = await fetcherRef.current();
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, deps);

  return { data, loading, error, refetch: () => load(true), reload: () => load(false), setData };
}

/** Wraps a mutation with toast error handling. Returns success boolean. */
export async function runMutation(fn: () => Promise<unknown>, successMsg?: string): Promise<boolean> {
  try {
    await fn();
    if (successMsg) toast.success(successMsg);
    return true;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : "Action failed");
    return false;
  }
}

/* ============ Formatting ============ */

export function fmtDate(d: string | Date | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function fmtDateTime(d: string | Date | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
  });
}

export function dueLabel(dueDate: string | Date, daysLeft: number): { text: string; tone: "danger" | "warn" | "ok" } {
  if (daysLeft < 0) {
    return { text: `Overdue by ${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? "" : "s"}`, tone: "danger" };
  }
  if (daysLeft === 0) return { text: "Due today", tone: "warn" };
  if (daysLeft <= 3) return { text: `Due in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`, tone: "warn" };
  return { text: `Due in ${daysLeft} days`, tone: "ok" };
}

/* ============ Types shared across views ============ */

export type BookSummary = {
  id: string;
  title: string;
  author: string;
  isbn?: string | null;
  coverImage?: string | null;
  publisher?: string;
  edition?: string | null;
  description?: string;
  shelfLocation?: string;
  availableCopies: number;
  totalCopies?: number;
  category?: { id: string; name: string } | null;
  subject?: { id: string; code: string; name: string; semester?: number } | null;
  department?: { id: string; code: string; name: string } | null;
  digitalStatus?: string;
  digitalUrl?: string | null;
  digitalNote?: string | null;
  googleVolumeId?: string | null;
  previewStatus?: string | null;
  infoLink?: string | null;
  previewLink?: string | null;
  sourceName?: string | null;
  isDemoInventory?: boolean;
};

export type Resource = {
  id: string;
  title: string;
  description: string;
  type: string;
  department?: { code: string; name: string } | null;
  subject?: { code: string; name: string } | null;
  semester: number;
  module?: string | null;
  link: string;
  status: string;
  views?: number;
  createdAt: string;
  uploadedBy?: { name: string; role: string } | null;
  verifiedBy?: { name: string } | null;
  reviewNote?: string | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
  documentType?: string | null;
  verificationStatus?: string | null;
  isSample?: boolean;
};

export type QuestionPaperItem = {
  id: string;
  title: string;
  subjectId: string;
  subject: { code: string; name: string; alsoOfferedTo?: string | null };
  department: { code: string; name: string };
  semester: number;
  year: number | null;
  scheme: string;
  examType: string;
  examSession?: string | null;
  source?: string;
  topics?: string;
  link: string;
  isSample?: boolean;
  sourceName?: string | null;
  sourceUrl?: string | null;
  documentType?: string;
  setNumber?: string | null;
  downloadAllowed?: boolean;
  verificationStatus?: string;
  lastChecked?: string | null;
};

export type SubjectDetail = {
  id: string;
  code?: string | null;
  name: string;
  scheme: string;
  semester: number;
  credits?: number | null;
  cieMarks?: number | null;
  seeMarks?: number | null;
  hoursText?: string | null;
  courseType?: string | null;
  courseCategory?: string | null;
  modulesJson?: string | null;
  addaModulesJson?: string | null;
  textbooksJson?: string | null;
  referencesJson?: string | null;
  cloJson?: string | null;
  syllabusPdfUrl?: string | null;
  syllabusSourceName?: string | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
  alsoOfferedTo?: string | null;
  verificationStatus?: string;
  department?: { code: string; name: string };
  _count?: { books: number; resources: number; questionPapers: number };
};

export type NotificationItem = {
  id: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  createdAt: string;
};

/* ============ Logo ============ */

export function Logo({ variant = "dark", size = "md" }: { variant?: "dark" | "light" | "teal"; size?: "sm" | "md" | "lg" }) {
  const dims = size === "sm" ? 28 : size === "lg" ? 44 : 34;
  const textColor = variant === "light" ? "text-ivory" : variant === "teal" ? "text-mist" : "text-navy";
  const subColor = variant === "light" ? "text-gold-soft" : variant === "teal" ? "text-coral" : "text-bluegrey";
  const isTeal = variant === "teal";
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span className="relative inline-flex items-center justify-center">
        <svg width={dims} height={dims} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <rect x="5" y="7" width="17" height="33" rx="3" fill={isTeal ? "#2a565e" : "#38483b"} />
          <rect x="24" y="7" width="17" height="33" rx="3" fill="url(#csTerra)" />
          <rect x="20.5" y="6" width="5" height="35" rx="1.5" fill={isTeal ? "#e78f78" : "#ede4d5"} opacity={isTeal ? "0.95" : "0.95"} />
          <rect x="10" y="14" width="7" height="2" rx="1" fill="#f6f3e8" opacity="0.85" />
          <rect x="10" y="18.5" width="7" height="2" rx="1" fill="#f6f3e8" opacity="0.5" />
          <rect x="10" y="23" width="5" height="2" rx="1" fill="#f6f3e8" opacity="0.35" />
          <rect x="29" y="14" width="7" height="2" rx="1" fill="#263b3d" opacity="0.55" />
          <rect x="29" y="18.5" width="7" height="2" rx="1" fill="#263b3d" opacity="0.38" />
          <rect x="29" y="23" width="5" height="2" rx="1" fill="#263b3d" opacity="0.26" />
          <path d="M3 43h42" stroke={isTeal ? "#467c78" : "#75866a"} strokeWidth="3" strokeLinecap="round" />
          <defs>
            <linearGradient id="csTerra" x1="24" y1="7" x2="41" y2="40" gradientUnits="userSpaceOnUse">
              <stop stopColor={isTeal ? "#467c78" : "#c99a7c"} />
              <stop offset="0.55" stopColor={isTeal ? "#3a6864" : "#b77c62"} />
              <stop offset="1" stopColor={isTeal ? "#1f4148" : "#9a5f44"} />
            </linearGradient>
          </defs>
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className={`font-display font-bold ${textColor} ${size === "lg" ? "text-[1.7rem]" : size === "sm" ? "text-base" : "text-[1.15rem]"} tracking-tight`}>
          CampusShelf
        </span>
        <span className={`${subColor} mt-[3px] text-[9px] font-semibold tracking-[0.22em] uppercase`}>
          Academic Library
        </span>
      </span>
    </span>
  );
}

/* ============ BookCover (genuine cover or CampusShelf placeholder) ============ */

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h << 5) - h + s.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h);
}

/* Subtle academic-subject pattern for the placeholder cover — texture only,
   keyed on the subject / category name so related books sit together. */
function coverPatternFor(subjectName?: string | null, categoryName?: string | null): string {
  const s = `${subjectName ?? ""} ${categoryName ?? ""}`.toLowerCase();
  if (/comput|program|software|data structure|algorithm|network|web|internet of things|robot|python|c\b|sql|database/.test(s)) return "cover-pattern-tech";
  if (/math|calcul|algebra|discrete|statistic|number theory|linear/.test(s)) return "cover-pattern-math";
  if (/electric|electronic|signal|communication|circuit|microelectro|power|machinery/.test(s)) return "cover-pattern-circuit";
  if (/mechanic|civil|thermodynam|machine|material|manufactur|workshop|structure|heat|drawing/.test(s)) return "cover-pattern-blueprint";
  return "cover-pattern-dots";
}

export function BookCover({
  book,
  className = "",
}: {
  book: {
    title: string;
    author: string;
    coverImage?: string | null;
    subject?: { name?: string | null; code?: string | null } | null;
    category?: { name?: string | null } | null;
  };
  className?: string;
}) {
  /* Genuine publisher cover, stored locally under /public/covers */
  if (book.coverImage) {
    return (
      <div
        className={`group/cover relative overflow-hidden rounded-lg bg-cream shadow-soft ring-1 ring-black/10 ${className}`}
      >
        <Image
          src={book.coverImage}
          alt={`Book cover: ${book.title}`}
          fill
          sizes="(max-width: 640px) 45vw, (max-width: 1024px) 25vw, 180px"
          className="object-cover transition-transform duration-500 group-hover/cover:scale-[1.04]"
        />
      </div>
    );
  }

  /* CampusShelf placeholder — navy/teal identity, real title + author +
     subject, and a clear CampusShelf imprint. It is obviously our own
     rendering, never a look-alike of the publisher's jacket. */
  /* author is mixed into the seed so same-titled books by different
     authors still get subtly distinct washes, not clone covers */
  const idx = hashString(`${book.title}|${book.author}`) % 8;
  const pattern = coverPatternFor(book.subject?.name, book.category?.name);
  const discipline = book.subject?.name?.trim() || book.category?.name?.trim() || "";
  const showFoil = hashString(`${book.title}|${book.author}f`) % 3 === 0;
  return (
    <div
      className={`group/cover relative overflow-hidden rounded-lg shadow-soft ring-1 ring-black/10 ${className}`}
      role="img"
      aria-label={`Placeholder cover for ${book.title}${discipline ? ` (${discipline})` : ""}`}
    >
      {/* teal wash */}
      <div className={`absolute inset-0 spine-gradient-${idx}`} />
      {/* subject texture */}
      <div className={`pointer-events-none absolute inset-0 ${pattern}`} />
      {/* sheen */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/12 via-transparent to-black/25" />
      {/* spine */}
      <div className="absolute left-0 top-0 bottom-0 w-[9px] bg-black/30" />
      <div className="absolute left-[10px] top-0 bottom-0 w-[1.5px] bg-white/25" />
      <div className="absolute left-[13px] top-0 bottom-0 w-[2px] bg-gold/50" />
      {/* foil edition mark */}
      {showFoil ? (
        <div className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full border border-gold-soft/50 bg-gold/25 backdrop-blur-[1px]">
          <BookOpen className="h-3 w-3 text-gold-soft" />
        </div>
      ) : null}
      {/* content block */}
      <div className="relative flex h-full flex-col justify-between p-3 pl-6">
        <div>
          <div className="h-[2.5px] w-7 rounded-full bg-gold/70" />
          {discipline ? (
            <p className="mt-2 line-clamp-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/65">
              {discipline}
            </p>
          ) : null}
        </div>
        <div>
          <p className="font-display text-[13px] font-semibold leading-snug text-white line-clamp-3 [text-shadow:0_1px_2px_rgba(0,0,0,0.35)]">
            {book.title}
          </p>
          <p className="mt-1.5 text-[10px] font-medium tracking-wide text-white/70 line-clamp-1">{book.author}</p>
          <div className="mt-2 flex items-center gap-1.5 border-t border-white/15 pt-1.5">
            <BookOpen className="h-2.5 w-2.5 shrink-0 text-white/50" aria-hidden="true" />
            <p className="text-[8px] font-semibold uppercase tracking-[0.22em] text-white/55">
              CampusShelf · Library Copy
            </p>
          </div>
        </div>
      </div>
      {/* hover lift accent */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0 bg-white/5 transition-all duration-300 group-hover/cover:h-full" />
    </div>
  );
}

/* ============ Digital access badge (catalogue cards) ============
   Compact, honest label for the book's verified digital status. */

const digitalBadge: Record<string, { label: string; cls: string; icon: ReactNode }> = {
  READ_ONLINE: {
    label: "Digital copy available",
    cls: "border-sage/40 bg-sage/10 text-sage",
    icon: <BookOpen className="h-3 w-3" aria-hidden="true" />,
  },
  ACCESS_VIA_PUBLISHER: {
    label: "Online access available",
    cls: "border-teal-action/40 bg-teal-tint text-teal-deep",
    icon: <BookOpen className="h-3 w-3" aria-hidden="true" />,
  },
  PREVIEW_AVAILABLE: {
    label: "Preview available",
    cls: "border-gold/50 bg-gold/10 text-gold-deep",
    icon: <BookOpen className="h-3 w-3" aria-hidden="true" />,
  },
  DIGITAL_ACCESS_RESTRICTED: {
    label: "Digital restricted",
    cls: "border-bluegrey/40 bg-bluegrey/10 text-bluegrey",
    icon: <Lock className="h-3 w-3" aria-hidden="true" />,
  },
  SOFT_COPY_NOT_AVAILABLE: {
    label: "Soft copy not available",
    cls: "border-ink-soft/25 bg-panel text-ink-soft/80",
    icon: <FileX className="h-3 w-3" aria-hidden="true" />,
  },
};

export function DigitalAccessBadge({ status, className = "" }: { status?: string | null; className?: string }) {
  const cfg = digitalBadge[status ?? "SOFT_COPY_NOT_AVAILABLE"] ?? digitalBadge.SOFT_COPY_NOT_AVAILABLE!;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-none ${cfg.cls} ${className}`}
      title={cfg.label}
    >
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

export function PreviewAccessBadge({
  previewStatus,
  digitalStatus,
  className = "",
}: {
  previewStatus?: string | null;
  digitalStatus?: string | null;
  className?: string;
}) {
  const isFullOnline =
    digitalStatus === "READ_ONLINE" ||
    digitalStatus === "ACCESS_VIA_PUBLISHER" ||
    previewStatus === "FULL_PREVIEW";
  const isLimitedPreview =
    !isFullOnline &&
    (previewStatus === "LIMITED_PREVIEW" || digitalStatus === "PREVIEW_AVAILABLE");

  if (isFullOnline) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border border-sage/40 bg-sage/10 px-2 py-0.5 text-[10px] font-medium leading-none text-sage ${className}`}
        title="Full Online Access"
      >
        <BookOpen className="h-3 w-3" aria-hidden="true" />
        Full Online Access
      </span>
    );
  }
  if (isLimitedPreview) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border border-gold/50 bg-gold/10 px-2 py-0.5 text-[10px] font-medium leading-none text-gold-deep ${className}`}
        title="Limited Preview"
      >
        <BookOpen className="h-3 w-3" aria-hidden="true" />
        Limited Preview
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-ink-soft/25 bg-panel px-2 py-0.5 text-[10px] font-medium leading-none text-ink-soft/80 ${className}`}
      title="Preview Unavailable"
    >
      <FileX className="h-3 w-3" aria-hidden="true" />
      Preview Unavailable
    </span>
  );
}

/* ============ Badges ============ */

const statusTone: Record<string, string> = {
  AVAILABLE: "bg-sage/15 text-sage border-sage/30",
  ISSUED: "bg-terracotta/10 text-gold-deep border-terracotta/30",
  RESERVED: "bg-gold/15 text-gold-deep border-gold/40",
  DAMAGED: "bg-terracotta/10 text-gold-deep border-terracotta/40",
  LOST: "bg-destructive/10 text-destructive border-destructive/30",
  PENDING: "bg-gold/15 text-gold-deep border-gold/40",
  APPROVED: "bg-sage/15 text-sage border-sage/30",
  READY: "bg-bluegrey/15 text-bluegrey border-bluegrey/40",
  REJECTED: "bg-destructive/10 text-destructive border-destructive/30",
  CANCELLED: "bg-muted text-muted-foreground border-border",
  FULFILLED: "bg-sage/15 text-sage border-sage/30",
  COMPLETED: "bg-sage/15 text-sage border-sage/30",
  ACTIVE: "bg-bluegrey/15 text-bluegrey border-bluegrey/40",
  RETURNED: "bg-sage/15 text-sage border-sage/30",
  ARCHIVED: "bg-muted text-muted-foreground border-border",
};

const statusDot: Record<string, string> = {
  AVAILABLE: "bg-sage",
  ISSUED: "bg-terracotta",
  RESERVED: "bg-gold",
  DAMAGED: "bg-terracotta",
  LOST: "bg-destructive",
  PENDING: "bg-gold",
  APPROVED: "bg-sage",
  READY: "bg-bluegrey",
  REJECTED: "bg-destructive",
  CANCELLED: "bg-muted-foreground/50",
  FULFILLED: "bg-sage",
  COMPLETED: "bg-sage",
  ACTIVE: "bg-bluegrey",
  RETURNED: "bg-sage",
  ARCHIVED: "bg-muted-foreground/50",
};

export function StatusBadge({ status }: { status: string }) {
  const tone = statusTone[status] || "bg-muted text-muted-foreground border-border";
  const dot = statusDot[status] || "bg-muted-foreground/50";
  return (
    <Badge variant="outline" className={`${tone} gap-1.5 font-medium text-[11px]`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </Badge>
  );
}

export function AvailabilityBadge({ available, total }: { available: number; total?: number }) {
  if (available > 0) {
    return (
      <Badge className="gap-1 border-0 bg-sage/90 font-medium text-[11px] text-white shadow-sm">
        <CheckCircle2 className="h-3 w-3" /> {available} available{total ? ` of ${total}` : ""}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-1 border-terracotta/40 bg-terracotta/10 font-medium text-[11px] text-terracotta">
      <CircleAlert className="h-3 w-3" /> Waitlist / reserve
    </Badge>
  );
}

const resourceTypeIcon: Record<string, React.ReactNode> = {
  NOTES: <BookOpen className="h-3.5 w-3.5" />,
  EBOOK: <BookOpen className="h-3.5 w-3.5" />,
  PDF: <FileText className="h-3.5 w-3.5" />,
  PPT: <Presentation className="h-3.5 w-3.5" />,
  LAB_MANUAL: <Puzzle className="h-3.5 w-3.5" />,
  FORMULA_SHEET: <Sigma className="h-3.5 w-3.5" />,
  ASSIGNMENT: <ClipboardList className="h-3.5 w-3.5" />,
  QUESTION_PAPER: <ScrollText className="h-3.5 w-3.5" />,
  REFERENCE_LINK: <Search className="h-3.5 w-3.5" />,
  PROJECT_DOC: <FileText className="h-3.5 w-3.5" />,
  JOURNAL: <GraduationCap className="h-3.5 w-3.5" />,
};

const resourceTypeLabel: Record<string, string> = {
  NOTES: "Study Notes",
  EBOOK: "Open Access E-Book",
  PDF: "Official Document",
  PPT: "Presentation",
  LAB_MANUAL: "Lab Manual",
  FORMULA_SHEET: "Formula Sheet",
  ASSIGNMENT: "Assignment / Tutorial",
  QUESTION_PAPER: "Question Paper",
  REFERENCE_LINK: "Reference Link",
  PROJECT_DOC: "Project Doc",
  JOURNAL: "Journal",
  SYLLABUS: "Syllabus",
};

export function ResourceTypeBadge({ type }: { type: string }) {
  return (
    <Badge variant="outline" className="bg-bluegrey-tint text-bluegrey border-bluegrey/30 gap-1 text-[11px]">
      {resourceTypeIcon[type] ?? <FileText className="h-3.5 w-3.5" />}
      {resourceTypeLabel[type] ?? type}
    </Badge>
  );
}

export function VerifiedBadge({ verifier }: { verifier?: string | null }) {
  if (!verifier) return null;
  return (
    <Badge className="bg-sage text-white border-0 gap-1 text-[11px] font-medium">
      <ShieldCheck className="h-3 w-3" /> Faculty verified
    </Badge>
  );
}

/* ============ Provenance & verification badges (real VTU data integration) ============ */

export function SourceBadge({ sourceName, source }: { sourceName?: string | null; source?: string | null }) {
  const name = sourceName || (source === "VTU_ADDA" ? "VTU Adda – Independent Academic Resource" : source === "VTU_OFFICIAL" ? "VTU – Official University Source" : null);
  if (!name) return null;
  const isOfficial = /official/i.test(name);
  const isAdda = /adda/i.test(name);
  return (
    <Badge
      variant="outline"
      className={`gap-1 text-[10.5px] font-medium ${
        isOfficial
          ? "border-teal-deep/40 bg-teal-deep/10 text-teal-deep"
          : isAdda
            ? "border-coral/40 bg-coral-tint text-coral-deep"
            : "border-border bg-muted text-muted-foreground"
      }`}
    >
      <ShieldCheck className="h-3 w-3" />
      {name}
    </Badge>
  );
}

const verificationTone: Record<string, string> = {
  VERIFIED: "border-sage/40 bg-sage/10 text-sage",
  OFFICIAL_LINK_BROKEN: "border-destructive/40 bg-destructive/10 text-destructive",
  NEEDS_VERIFICATION: "border-gold/50 bg-gold/15 text-gold-deep",
  UNVERIFIED: "border-gold/50 bg-gold/15 text-gold-deep",
};

const verificationText: Record<string, string> = {
  VERIFIED: "Link verified",
  OFFICIAL_LINK_BROKEN: "Official link currently unavailable",
  NEEDS_VERIFICATION: "Needs verification",
  UNVERIFIED: "Unverified",
};

export function VerificationBadge({ status }: { status?: string | null }) {
  if (!status) return null;
  return (
    <Badge variant="outline" className={`gap-1 text-[10.5px] font-medium ${verificationTone[status] ?? verificationTone.UNVERIFIED}`}>
      {status === "VERIFIED" ? <ShieldCheck className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
      {verificationText[status] ?? status}
    </Badge>
  );
}

export function DemoInventoryBadge({ className = "" }: { className?: string }) {
  return (
    <Badge variant="outline" className={`gap-1 border-coral/40 bg-coral-tint text-coral-deep text-[10.5px] font-medium ${className}`}>
      Demo Availability
    </Badge>
  );
}

/* ============ Paper type label (question papers) ============ */

export function paperTypeLabel(examType: string): string {
  if (examType === "MODEL") return "Model Paper";
  if (examType === "INTERNAL") return "College-Shared Paper";
  return "Previous Examination Paper";
}

/* ============ StatCard ============ */

export function StatCard({
  icon,
  label,
  value,
  hint,
  tone = "navy",
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  hint?: string;
  tone?: "navy" | "gold" | "sage" | "terracotta" | "bluegrey";
}) {
  const tones: Record<string, string> = {
    navy: "from-navy to-navy-light text-ivory shadow-[0_4px_12px_-4px_rgba(22,50,79,0.5)]",
    gold: "from-gold to-gold-deep text-navy-deep shadow-[0_4px_12px_-4px_rgba(201,162,39,0.55)]",
    sage: "from-sage to-[#52614a] text-white shadow-[0_4px_12px_-4px_rgba(100,116,90,0.5)]",
    terracotta: "from-terracotta to-[#8a421f] text-white shadow-[0_4px_12px_-4px_rgba(163,85,46,0.5)]",
    bluegrey: "from-bluegrey to-[#46617e] text-white shadow-[0_4px_12px_-4px_rgba(91,122,153,0.5)]",
  };
  return (
    <div className="card-hover relative overflow-hidden rounded-xl border border-border/80 bg-card p-4 shadow-soft">
      <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-transparent via-gold/50 to-transparent opacity-70" />
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="mt-1.5 font-display text-[1.75rem] font-bold leading-none text-navy tabular-nums">{value}</p>
          {hint ? <p className="mt-1.5 truncate text-[11px] text-muted-foreground">{hint}</p> : null}
        </div>
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${tones[tone]}`}
        >
          {icon}
        </div>
      </div>
    </div>
  );
}

/* ============ Empty state ============ */

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
      <div className="pointer-events-none absolute -top-16 left-1/2 h-40 w-[280px] -translate-x-1/2 rounded-full bg-gold/5 blur-2xl" />
      <div className="relative">
        <div className="absolute -inset-3 rounded-full border border-gold/15" />
        <div className="absolute -inset-1.5 rounded-full border border-gold/25" />
        <div className="relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-secondary to-bluegrey-tint text-bluegrey shadow-inner">
          {icon ?? <Inbox className="h-6 w-6" />}
        </div>
      </div>
      <p className="mt-4 font-display text-base font-semibold text-navy">{title}</p>
      {hint ? <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">{hint}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

/* ============ Loading ============ */

export function Spinner({ className = "" }: { className?: string }) {
  return <Loader2 className={`h-4 w-4 animate-spin ${className}`} />;
}

export function PageLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-4 text-muted-foreground">
      <div className="relative flex items-end gap-1.5" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="w-2.5 rounded-sm bg-gold/80"
            style={{
              height: `${18 - i * 4}px`,
              animation: `floatSlow 1.2s ease-in-out ${i * 0.15}s infinite`,
            }}
          />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-gold" />
        <p className="text-sm">{label}</p>
      </div>
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
        <div className="flex-1">
          <p className="font-medium text-destructive">Something went wrong</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{message}</p>
          {onRetry ? (
            <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
              Try again
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ============ Section title ============ */

export function SectionTitle({
  kicker,
  title,
  description,
  align = "left",
}: {
  kicker?: string;
  title: string;
  description?: string;
  align?: "left" | "center";
}) {
  return (
    <div className={align === "center" ? "text-center mx-auto max-w-2xl" : ""}>
      {kicker ? (
        <p
          className={`flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-coral-deep ${
            align === "center" ? "justify-center" : ""
          }`}
        >
          <span className="hidden sm:block h-[1.5px] w-6 bg-coral/70" aria-hidden="true" />
          {kicker}
          <span className="ornament-coral" aria-hidden="true" />
        </p>
      ) : null}
      <h2 className="mt-2 font-display text-[1.65rem] font-bold leading-tight text-ink sm:text-3xl">{title}</h2>
      {description ? (
        <p className={`mt-2.5 text-sm leading-relaxed text-ink-soft sm:text-base ${align === "center" ? "mx-auto max-w-xl" : "max-w-2xl"}`}>
          {description}
        </p>
      ) : null}
    </div>
  );
}

/* ============ Confirm dialog ============ */

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  destructive = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display">{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            className={destructive ? "bg-destructive text-white hover:bg-destructive/90" : ""}
            onClick={async (e) => {
              e.preventDefault();
              setBusy(true);
              await onConfirm();
              setBusy(false);
              onOpenChange(false);
            }}
          >
            {busy ? <Spinner className="mr-2" /> : null}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/* ============ Small shared bits ============ */

export function DueTone({ text, tone }: { text: string; tone: "danger" | "warn" | "ok" }) {
  const cls =
    tone === "danger"
      ? "text-destructive bg-destructive/10 border-destructive/30"
      : tone === "warn"
        ? "text-[#7a5f14] bg-gold/15 border-gold/40"
        : "text-sage bg-sage/10 border-sage/30";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${cls}`}>
      <Clock className="h-3 w-3" />
      {text}
    </span>
  );
}

export function DateLine({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      {icon ?? <Calendar className="h-3.5 w-3.5" />}
      {children}
    </span>
  );
}

export function BookmarkButton({ saved, onClick, className = "" }: { saved: boolean; onClick: () => void; className?: string }) {
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={saved ? "Remove from wishlist" : "Save to wishlist"}
      className={`${className} ${saved ? "border-coral bg-coral-tint text-coral-deep" : "text-ink-soft"}`}
      onClick={onClick}
    >
      <Bookmark className={`h-4 w-4 ${saved ? "fill-coral text-coral" : ""}`} />
    </Button>
  );
}

/* ============ Document viewer (embedded, honest fallbacks — never a blank page) ============ */

const PROXY_HOSTS = ["vtu.ac.in", "www.vtu.ac.in"];

function drivePreviewUrl(url: string): string | null {
  const m = url.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  return m ? `https://drive.google.com/file/d/${m[1]}/preview` : null;
}

export type ViewerDoc = {
  title: string;
  url: string;
  documentType?: string | null; // EXTERNAL_PDF | FOLDER_PAGE | EXTERNAL_PAGE
  sourceName?: string | null;
  sourceUrl?: string | null;
  downloadAllowed?: boolean;
  metaBadges?: string[]; // document facts shown above the frame (scheme, semester, effective year…)
  openLabel?: string; // label for the open-original-document button (default "Open Original Source")
};

export function DocumentViewerDialog({
  open,
  onOpenChange,
  doc,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  doc: ViewerDoc | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Three fixed sections (header / scrollable viewer / footer): the modal
          uses ~90% of the viewport on desktop and almost the full screen on
          mobile, so wide PDF pages and the complete toolbar stay visible and
          the footer never overlaps the document or its controls. */}
      <DialogContent className="flex h-[92vh] w-[96vw] max-w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden p-0 sm:h-[90vh] sm:w-[92vw] sm:max-w-[1150px]">
        {doc ? (
          <ViewerBody key={doc.url} doc={doc} onOpenChange={onOpenChange} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ViewerBody({ doc, onOpenChange }: { doc: ViewerDoc; onOpenChange: (open: boolean) => void }) {
  const [frameFailed, setFrameFailed] = useState(false);
  const [frameErrorMsg, setFrameErrorMsg] = useState<string | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const loadedRef = useRef(false);

  useEffect(() => {
    const mode = viewerMode(doc);
    if (mode !== "iframe" && mode !== "drive-preview") return;
    const t = setTimeout(() => {
      if (!loadedRef.current) setTimedOut(true);
    }, 15000);
    return () => clearTimeout(t);
  }, [doc]);

  const mode = viewerMode(doc);
  const preview = mode === "drive-preview" ? drivePreviewUrl(doc.url) : null;
  const proxied = mode === "iframe" && PROXY_HOSTS.includes(safeHost(doc.url));
  const frameSrc = preview ?? (proxied ? `/api/reader/proxy?url=${encodeURIComponent(doc.url)}` : doc.url);

  const handleFrameLoad = (e: React.SyntheticEvent<HTMLIFrameElement | HTMLObjectElement>) => {
    loadedRef.current = true;
    setLoaded(true);
    // detect proxy error responses (same-origin JSON error body) and surface
    // the original server's exact failure, e.g. "HTTP 404" for a file that
    // VTU lists but currently does not serve — no invented substitute is shown
    try {
      const body = (e.target as HTMLIFrameElement).contentDocument?.body?.innerText?.slice(0, 200) ?? "";
      if (body.startsWith("{") && body.includes("error")) {
        try {
          const parsed = JSON.parse(body) as { error?: string };
          setFrameErrorMsg(parsed.error || null);
        } catch {
          setFrameErrorMsg(null);
        }
        setFrameFailed(true);
      }
    } catch {
      /* cross-origin frame — expected for drive previews */
    }
  };

  return (
    <>
        <DialogHeader className="shrink-0 border-b bg-mist px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <div className="min-w-0">
              <BackButton className="mb-1" onClick={() => onOpenChange(false)} />
              <DialogTitle className="truncate font-display text-base">{doc.title}</DialogTitle>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {doc.sourceName ? <SourceBadge sourceName={doc.sourceName} /> : null}
                {(doc.metaBadges ?? []).map((b) => (
                  <Badge key={b} variant="outline" className="border-border bg-card text-[10.5px] text-muted-foreground">{b}</Badge>
                ))}
                {doc.documentType === "FOLDER_PAGE" ? (
                  <Badge variant="outline" className="text-[10.5px] border-border bg-card text-muted-foreground">Archive folder</Badge>
                ) : null}
              </div>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable viewer area — takes all remaining height, keeps the
            footer clear of the PDF and its toolbar */}
        <div className="relative min-h-0 flex-1 overflow-auto bg-white">
          {mode === "unsupported" ? (
            <ViewerFallback
              icon={<ExternalLink className="h-6 w-6" />}
              title="This document opens on the original website"
              message={
                doc.documentType === "FOLDER_PAGE"
                  ? "This is an archive folder maintained by the original source. CampusShelf links to it directly without rehosting the files inside."
                  : "This resource is a web page on the source site (not a PDF file), so it cannot be embedded here. Use the button below — it opens in a new tab."
              }
              doc={doc}
            />
          ) : frameFailed || (timedOut && !loaded) ? (
            <ViewerFallback
              icon={<AlertTriangle className="h-6 w-6" />}
              title={frameErrorMsg ? "The original server could not provide this document" : "The document could not be displayed here"}
              message={
                frameErrorMsg ??
                "The original server may be slow, unavailable, or may not allow embedded viewing. The document itself is unchanged — open it on the original site, or try again in a moment."
              }
              doc={doc}
              onRetry={() => {
                setFrameFailed(false);
                setFrameErrorMsg(null);
                setTimedOut(false);
                setLoaded(false);
              }}
            />
          ) : (
            <>
              {mode === "drive-preview" ? (
                <iframe
                  key={frameSrc}
                  src={frameSrc}
                  title={`Document viewer: ${doc.title}`}
                  className="h-full w-full border-0"
                  sandbox="allow-scripts allow-same-origin allow-popups"
                  referrerPolicy="no-referrer-when-downgrade"
                  onLoad={handleFrameLoad}
                  onError={() => setFrameFailed(true)}
                />
              ) : (
                /* PDFs embed through <object> so browsers without an inline PDF
                   viewer show a suitable message (with the working new-tab open)
                   instead of a blank frame; capable browsers render the same
                   file with their built-in zoom and page navigation. */
                <object
                  key={frameSrc}
                  data={frameSrc}
                  type="application/pdf"
                  title={`Document viewer: ${doc.title}`}
                  className="h-full w-full border-0"
                  onLoad={handleFrameLoad}
                  onError={() => setFrameFailed(true)}
                >
                  <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
                    <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
                      This browser cannot display PDF files inline. The document itself is
                      unchanged — use the button below to read it; it opens the same file
                      directly.
                    </p>
                    <Button size="sm" className="bg-teal-action text-white hover:bg-teal-action-dark" asChild>
                      <a href={doc.sourceUrl || doc.url} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" /> {doc.openLabel ?? "Open Original Source"}
                      </a>
                    </Button>
                  </div>
                </object>
              )}
              {!loaded ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-mist text-muted-foreground">
                  <Spinner className="h-6 w-6" />
                  <p className="text-sm">Loading document from the original source…</p>
                </div>
              ) : null}
            </>
          )}
        </div>

        <DialogFooter className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t bg-mist px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {doc.downloadAllowed ? (
              <Button variant="outline" size="sm" asChild>
                <a href={frameSrc} download target="_blank" rel="noreferrer">
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </a>
              </Button>
            ) : null}
            <Button size="sm" className="bg-teal-action text-white hover:bg-teal-action-dark" asChild>
              <a href={doc.sourceUrl || doc.url} target="_blank" rel="noreferrer">
                <ExternalLink className="h-3.5 w-3.5" /> {doc.openLabel ?? "Open Original Source"}
              </a>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onOpenChange(false)}
              aria-label="Close the document viewer"
            >
              Close
            </Button>
          </div>
        </DialogFooter>
    </>
  );
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

function viewerMode(doc: ViewerDoc): "drive-preview" | "iframe" | "unsupported" {
  const type = doc.documentType ?? "EXTERNAL_PDF";
  if (type === "FOLDER_PAGE" || type === "EXTERNAL_PAGE" || type === "RESTRICTED" || type === "MISSING") return "unsupported";
  /* CampusShelf-hosted documents (e.g. CampusShelf Revision Sheets under
     /revision-sheets/…) are same-origin PDFs — embed them directly */
  if (doc.url.startsWith("/")) return "iframe";
  const host = safeHost(doc.url);
  if (host.includes("drive.google.com")) {
    return drivePreviewUrl(doc.url) ? "drive-preview" : "unsupported";
  }
  if (PROXY_HOSTS.includes(host)) return "iframe";
  // other hosts: do not attempt to frame arbitrary sites — open externally with an honest notice
  return "unsupported";
}

function ViewerFallback({
  icon,
  title,
  message,
  doc,
  onRetry,
}: {
  icon: React.ReactNode;
  title: string;
  message: string;
  doc: ViewerDoc;
  onRetry?: () => void;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-coral-tint text-coral-deep">{icon}</div>
      <div>
        <p className="font-display text-base font-semibold text-ink">{title}</p>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft">{message}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
        <Button size="sm" className="bg-teal-action text-white hover:bg-teal-action-dark" asChild>
          <a href={doc.sourceUrl || doc.url} target="_blank" rel="noreferrer">
            <ExternalLink className="h-3.5 w-3.5" /> {doc.openLabel ?? "Open Original Source"}
          </a>
        </Button>
      </div>
    </div>
  );
}

/* ============ Login Required Modal (4 academic sections) ============ */

export function LoginRequiredDialog({
  open,
  onOpenChange,
  returnTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnTo?: string;
}) {
  const { navigate } = useApp();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md border-teal-deep/15 bg-panel">
        <DialogHeader>
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-teal-tint text-teal-deep">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <DialogTitle className="font-display text-xl font-bold text-ink">
            Login Required
          </DialogTitle>
          <DialogDescription className="pt-1 text-sm leading-relaxed text-ink-soft">
            Please log in to your CampusShelf account to explore books, access academic resources, view question papers and browse student projects.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="mt-2 gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="border-teal-deep/20 text-ink hover:bg-mist"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => {
              onOpenChange(false);
              navigate({ name: "auth", mode: "login", returnTo });
            }}
            className="bg-teal-action font-medium text-white hover:bg-teal-action-dark"
          >
            Login
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

