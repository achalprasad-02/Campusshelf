"use client";

/* CampusShelf — Librarian Portal
 * Staff console: circulation desk, reservations, exchange supervision, purchase
 * suggestions, book & copy management, digital resource review, question papers,
 * project archive, reports & analytics, and student administration.
 */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeftRight, ArrowRight, BarChart3, BookOpen, BookUp2, Bookmark,
  CheckCircle2, CircleAlert, ClipboardList, ExternalLink, Eye, FileText, FolderOpen, GraduationCap,
  Handshake, Info, Layers, LayoutDashboard, LibraryBig, Lightbulb, PackagePlus, Pencil, Plus,
  RefreshCcw, ScrollText, Search, Settings2, ShieldCheck, Trash2, TrendingUp, Undo2, Users,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  AvailabilityBadge, BackButton, BookCover, ConfirmDialog, DateLine, DueTone, EmptyState, ErrorBox, Logo, PageLoader,
  ResourceTypeBadge, Spinner, StatCard, StatusBadge, VerifiedBadge, api, dueLabel, fmtDate, fmtDateTime,
  runMutation, useAsyncData, type BookSummary, type Resource,
} from "../ui";
import { useApp } from "../context";
import GoogleBooksImporter from "../GoogleBooksImporter";

/* ============ Types ============ */

type List<T> = { items: T[] };

type LibSettings = {
  borrowLimit: number; loanDays: number; maxRenewals: number; reservationLimit: number;
  reservationHoldDays: number; finePerDay: number; exchangeEnabled: boolean;
};

type StaffBorrowing = {
  id: string; issueDate: string; dueDate: string; returnDate?: string | null; status: string; renewals: number;
  daysLeft?: number | null; overdue?: boolean; estimatedFine?: number;
  book: { id: string; title: string; author: string; isbn?: string; shelfLocation?: string | null; category?: { name: string } | null };
  copy?: { id: string; accessionNumber: string } | null;
  user: { id: string; name: string; loginId: string; email?: string; studentProfile?: { usn?: string | null } | null };
  issuedBy?: { name: string } | null;
};

type DashStats = {
  totalBooks: number; totalCopies: number; availableCopies: number; issuedCopies: number; damagedLost: number;
  activeLoans: number; overdueCount: number; dueSoon: number; pendingReservations: number; pendingExchanges: number;
  pendingPurchases: number; pendingResources: number; studentCount: number;
};

type ActivityLog = { id: string; action: string; detail: string; createdAt: string; user: { name: string; role: string } };
type DashboardData = { stats: DashStats; overdue: StaffBorrowing[]; recentActivity: ActivityLog[]; settings: LibSettings };

type StaffReservation = {
  id: string; status: string; note?: string | null; requestedAt: string; decidedAt?: string | null;
  book: { id: string; title: string; author: string; isbn?: string; shelfLocation?: string | null };
  user: { id: string; name: string; loginId: string; email?: string; studentProfile?: { usn?: string | null } | null };
  decidedBy?: { name: string } | null;
};

type ExchangeRow = {
  id: string; note?: string | null; status: string; createdAt: string; decidedAt?: string | null;
  offeredBook: { id: string; title: string; author: string };
  requestedBook?: { id: string; title: string; author: string } | null;
  user: { id: string; name: string; loginId: string; email?: string; studentProfile?: { usn?: string | null } | null };
  decidedBy?: { name: string } | null;
};

type PurchaseRow = {
  id: string; title: string; author: string; isbn?: string | null; subject: string; reason: string;
  status: string; adminNote?: string | null; createdAt: string; decidedAt?: string | null;
  user: { name: string; loginId: string; email?: string; studentProfile?: { usn?: string | null } | null };
  decidedBy?: { name: string } | null;
};

type CopyRow = { id: string; accessionNumber: string; status: string; conditionNote?: string | null; borrowings?: { user: { name: string; loginId: string } }[] };
type CopiesData = { book: { id: string; title: string }; copies: CopyRow[] };
type BooksPage = { items: BookSummary[]; total: number; page: number; perPage: number; totalPages: number };

type Department = {
  id: string; code: string; name: string; bookCount?: number; subjectCount?: number; studentCount?: number;
  subjects?: { id: string; code: string; name: string; semester: number }[];
};

type SubjectRow = {
  id: string; code: string; name: string; semester: number;
  department?: { code: string; name: string };
  _count?: { books: number; resources: number; questionPapers: number };
};

type CategoryRow = { id: string; name: string; bookCount?: number };
type OverviewData = { categories: CategoryRow[] };

type StudentRow = {
  id: string; loginId: string; name: string; email: string; active: boolean; usn?: string | null;
  semester?: number | null; departmentCode?: string | null; departmentName?: string | null; activeLoans: number;
};

type DetailBorrowing = {
  id: string; status: string; issueDate: string; dueDate: string; returnDate?: string | null;
  book: { title: string };
  copy?: { accessionNumber: string } | null;
};
type DetailReservation = { id: string; status: string; requestedAt: string; book: { title: string } };
type StudentDetailData = {
  student: {
    id: string; loginId: string; name: string; email: string; active: boolean;
    usn?: string | null; semester?: number | null; department?: { code: string; name: string } | null;
  };
  borrowings: DetailBorrowing[];
  reservations: DetailReservation[];
};

type QPaper = {
  id: string; title: string; year: number; scheme: string; examType: string; topics: string; link: string;
  subject: { code: string; name: string };
  department: { code: string; name: string };
  semester: number;
};

type ProjectRow = {
  id: string; title: string; abstract: string; academicYear: string; technologies: string;
  teamMembers?: string | null; link?: string | null; status: string;
  department: { code: string; name: string };
  guide?: { name: string } | null;
};
type ProjectsData = { items: ProjectRow[]; years: string[] };

type CountedBook = { count: number; book: { id: string; title: string; author: string; availableCopies: number } | null };

type AnalyticsData = {
  mostBorrowed: CountedBook[];
  topReserved: CountedBook[];
  unmetDemand: CountedBook[];
  overdue: { book: { title: string }; user: { name: string; loginId: string }; dueDate: string }[];
  underused: { id: string; title: string; author: string; category?: { name: string } | null }[];
  popularSubjects: { subject: string; count: number }[];
  collectionGaps: { name: string; books: number; available: number }[];
  resourcesByType: { type: string; _count: { type: number } }[];
  copiesByStatus: { status: string; _count: { status: number } }[];
  recentIssuesCount: number;
  trend: { month: string; issues: number }[];
};

type ReturnResult = { overdueDays: number; fine: number };

/* ============ Tab registry ============ */

type LibTab = "overview" | "circulation" | "reservations" | "exchanges" | "purchases" | "books" | "resources" | "qpapers" | "projects" | "analytics" | "students";

const TAB_IDS: LibTab[] = ["overview", "circulation", "reservations", "exchanges", "purchases", "books", "resources", "qpapers", "projects", "analytics", "students"];

const TAB_ITEMS: { id: LibTab; label: string; icon: ReactNode; pendingKey?: keyof DashStats }[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: "circulation", label: "Circulation", icon: <ArrowLeftRight className="h-4 w-4" /> },
  { id: "reservations", label: "Reservations", icon: <Bookmark className="h-4 w-4" />, pendingKey: "pendingReservations" },
  { id: "exchanges", label: "Exchange Requests", icon: <Handshake className="h-4 w-4" />, pendingKey: "pendingExchanges" },
  { id: "purchases", label: "Purchase Suggestions", icon: <Lightbulb className="h-4 w-4" />, pendingKey: "pendingPurchases" },
  { id: "books", label: "Book Management", icon: <LibraryBig className="h-4 w-4" /> },
  { id: "resources", label: "Digital Resources", icon: <FileText className="h-4 w-4" />, pendingKey: "pendingResources" },
  { id: "qpapers", label: "Question Papers", icon: <ScrollText className="h-4 w-4" /> },
  { id: "projects", label: "Project Archive", icon: <FolderOpen className="h-4 w-4" /> },
  { id: "analytics", label: "Reports & Analytics", icon: <BarChart3 className="h-4 w-4" /> },
  { id: "students", label: "Students", icon: <Users className="h-4 w-4" /> },
];

const RESOURCE_TYPE_OPTIONS = [
  { value: "NOTES", label: "Faculty Notes" },
  { value: "EBOOK", label: "E-Book" },
  { value: "PDF", label: "Study Material (PDF)" },
  { value: "PPT", label: "Presentation" },
  { value: "LAB_MANUAL", label: "Lab Manual" },
  { value: "QUESTION_PAPER", label: "Question Paper" },
  { value: "REFERENCE_LINK", label: "Reference Link" },
  { value: "PROJECT_DOC", label: "Project Document" },
  { value: "JOURNAL", label: "Journal" },
];

const COPY_EDITABLE_STATUSES = ["AVAILABLE", "RESERVED", "DAMAGED", "LOST"] as const;
const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8];

/* ============ Local helpers ============ */

const DAY_MS = 86400000;

/** Mirrors the server's daysLeft computation (Math.ceil of the delta in days). */
function daysLeftOf(due: string | Date): number {
  return Math.ceil((new Date(due).getTime() - Date.now()) / DAY_MS);
}

function initialsOf(name: string): string {
  return name.split(" ").map((p) => p.charAt(0)).slice(0, 2).join("").toUpperCase();
}

function labelize(s: string): string {
  return s === "ALL" ? "All" : s.charAt(0) + s.slice(1).toLowerCase();
}

function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/* ============ Shared local subcomponents ============ */

function TabHeading({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="font-display text-xl font-bold text-navy sm:text-2xl">{title}</h2>
        {sub ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{sub}</p> : null}
      </div>
      {actions}
    </div>
  );
}

function ListSkeleton({ rows = 4, height = "h-16" }: { rows?: number; height?: string }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className={`${height} w-full rounded-xl`} />)}
    </div>
  );
}

/** Card frame with built-in loading / error / empty handling. */
function ListFrame({ loading, error, onRetry, isEmpty, empty, footer, children }: {
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  isEmpty: boolean;
  empty: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border/80 bg-card shadow-soft">
      {loading ? <div className="p-4"><ListSkeleton /></div>
        : error ? <div className="p-4"><ErrorBox message={error} onRetry={onRetry} /></div>
        : isEmpty ? <div className="p-4">{empty}</div>
        : children}
      {!loading && !error && !isEmpty && footer}
    </div>
  );
}

function Chips<T extends string>({ value, options, onChange, ariaLabel }: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1 cs-scroll" role="tablist" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-medium transition ${
            value === o.value ? "border-navy bg-navy text-ivory" : "border-border bg-card text-muted-foreground hover:border-gold/60 hover:text-navy"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function statusChips<T extends string>(values: readonly T[]): { value: T; label: string }[] {
  return values.map((s) => ({ value: s, label: labelize(s) }));
}

function PanelCard({ title, description, action, children, className = "" }: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-border/80 bg-card shadow-soft ${className}`}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold text-navy">{title}</h3>
          {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

function BlankNote({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-border bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/** Labelled form field wrapper (optionally spanning both grid columns). */
function Field({ label, children, span = false }: { label: string; children: ReactNode; span?: boolean }) {
  return (
    <div className={`space-y-1.5 ${span ? "sm:col-span-2" : ""}`}>
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

function StudentTag({ user }: { user: { name: string; loginId: string; studentProfile?: { usn?: string | null } | null } }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-medium text-navy">{user.name}</p>
      <p className="truncate text-xs text-muted-foreground">{user.studentProfile?.usn ? `${user.studentProfile.usn} · ` : ""}{user.loginId}</p>
    </div>
  );
}

function BarList({ items, barClass, emptyLabel = "No data yet" }: {
  items: { label: string; sub?: string; value: number }[];
  barClass: string;
  emptyLabel?: string;
}) {
  if (items.length === 0) return <BlankNote>{emptyLabel}</BlankNote>;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="space-y-3">
      {items.map((it) => (
        <div key={it.label}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 truncate text-xs font-medium text-navy">
              {it.label}
              {it.sub ? <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">{it.sub}</span> : null}
            </p>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">{it.value}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-muted">
            <div className={`h-full rounded-full transition-all duration-500 ${barClass}`} style={{ width: `${Math.max(6, (it.value / max) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function TrendBars({ trend }: { trend: { month: string; issues: number }[] }) {
  const max = Math.max(...trend.map((t) => t.issues), 1);
  return (
    <div className="flex items-end gap-2 sm:gap-3">
      {trend.map((t) => (
        <div key={t.month} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
          <span className="text-[10px] font-semibold tabular-nums text-navy">{t.issues}</span>
          <div className="flex h-24 w-full max-w-[46px] items-end rounded-md bg-muted/70 p-1">
            <div className="w-full rounded-sm bg-gradient-to-t from-gold-deep to-gold transition-all duration-500" style={{ height: `${Math.max(8, (t.issues / max) * 100)}%` }} />
          </div>
          <span className="truncate text-[10px] text-muted-foreground">{t.month}</span>
        </div>
      ))}
    </div>
  );
}

function activityIcon(action: string): { icon: ReactNode; cls: string } {
  if (action.startsWith("BOOK_ISSUE")) return { icon: <BookUp2 className="h-4 w-4" />, cls: "bg-bluegrey-tint text-bluegrey" };
  if (action.startsWith("BOOK_RETURN")) return { icon: <Undo2 className="h-4 w-4" />, cls: "bg-sage/15 text-sage" };
  if (action.startsWith("RESERVATION")) return { icon: <Bookmark className="h-4 w-4" />, cls: "bg-gold/15 text-gold-deep" };
  if (action.startsWith("EXCHANGE")) return { icon: <Handshake className="h-4 w-4" />, cls: "bg-bluegrey-tint text-bluegrey" };
  if (action.includes("RESOURCE") || action.includes("QP_")) return { icon: <FileText className="h-4 w-4" />, cls: "bg-gold/15 text-gold-deep" };
  if (action.startsWith("BOOK_CREATE") || action.startsWith("COPIES_ADD") || action.startsWith("PROJECT_ADD"))
    return { icon: <PackagePlus className="h-4 w-4" />, cls: "bg-sage/15 text-sage" };
  return { icon: <ClipboardList className="h-4 w-4" />, cls: "bg-muted text-muted-foreground" };
}

/* ============ Issue form (shared by circulation tab + quick-action dialog) ============ */

function IssueForm({ settings, onIssued }: { settings: LibSettings; onIssued: () => void }) {
  const studentsQ = useAsyncData<StudentRow[]>(() => api<List<StudentRow>>("students").then((r) => r.items), []);
  const [studentQuery, setStudentQuery] = useState("");
  const debouncedStudent = useDebounced(studentQuery);
  const [userId, setUserId] = useState("none");
  const [bookQuery, setBookQuery] = useState("");
  const debouncedBook = useDebounced(bookQuery);
  const [bookId, setBookId] = useState("none");
  const [copyId, setCopyId] = useState("none");
  const [issuing, setIssuing] = useState(false);

  const students = studentsQ.data ?? [];
  const filteredStudents = useMemo(() => {
    const q = debouncedStudent.trim().toLowerCase();
    const base = q
      ? students.filter((s) => s.name.toLowerCase().includes(q) || s.loginId.toLowerCase().includes(q) || (s.usn ?? "").toLowerCase().includes(q))
      : students;
    return base.slice(0, 60);
  }, [students, debouncedStudent]);

  const booksQ = useAsyncData<BookSummary[]>(
    () => api<BooksPage>(`books?query=${encodeURIComponent(debouncedBook.trim())}&availability=available&perPage=30&sort=title`).then((r) => r.items),
    [debouncedBook]
  );
  const copiesQ = useAsyncData<CopyRow[]>(
    () => (bookId !== "none" ? api<CopiesData>(`books/${bookId}/copies`).then((r) => r.copies.filter((c) => c.status === "AVAILABLE")) : Promise.resolve([])),
    [bookId]
  );

  const selectedStudent = students.find((s) => s.id === userId) ?? null;
  const selectedBook = (booksQ.data ?? []).find((b) => b.id === bookId) ?? null;
  const availableCopies = copiesQ.data ?? [];
  const duePreview = new Date(Date.now() + settings.loanDays * DAY_MS);

  useEffect(() => { setCopyId("none"); }, [bookId]);

  const submit = async () => {
    if (userId === "none" || copyId === "none") return;
    setIssuing(true);
    const ok = await runMutation(() => api("borrowings", { method: "POST", json: { userId, copyId } }), "Book issued successfully");
    setIssuing(false);
    if (ok) {
      setUserId("none");
      setStudentQuery("");
      setBookId("none");
      setCopyId("none");
      setBookQuery("");
      onIssued();
    }
  };

  return (
    <div className="space-y-4">
      <Field label="1 · Select student">
        <Input id="issue-student-search" placeholder="Filter by name, USN or login ID…" value={studentQuery} onChange={(e) => setStudentQuery(e.target.value)} className="h-10 bg-background" />
        <Select value={userId} onValueChange={setUserId} disabled={studentsQ.loading}>
          <SelectTrigger className="mt-1.5 h-10 w-full bg-background" aria-label="Select student">
            <SelectValue placeholder={studentsQ.loading ? "Loading students…" : "Choose a student"} />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {filteredStudents.length === 0
              ? <div className="px-3 py-4 text-center text-sm text-muted-foreground">No matching students</div>
              : filteredStudents.map((s) => <SelectItem key={s.id} value={s.id}>{s.name} — {s.usn || s.loginId} ({s.activeLoans} active)</SelectItem>)}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {selectedStudent
            ? `${selectedStudent.activeLoans} of ${settings.borrowLimit} allowed loans currently active${!selectedStudent.active ? " · account inactive" : ""}`
            : `Students may borrow up to ${settings.borrowLimit} books at a time.`}
        </p>
      </Field>

      <Field label="2 · Select book title">
        <Input id="issue-book-search" placeholder="Search available titles…" value={bookQuery} onChange={(e) => setBookQuery(e.target.value)} className="h-10 bg-background" />
        <Select value={bookId} onValueChange={setBookId} disabled={booksQ.loading}>
          <SelectTrigger className="mt-1.5 h-10 w-full bg-background" aria-label="Select book title">
            <SelectValue placeholder={booksQ.loading ? "Searching catalogue…" : "Choose an available book"} />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {(booksQ.data ?? []).length === 0
              ? <div className="px-3 py-4 text-center text-sm text-muted-foreground">No available books match</div>
              : (booksQ.data ?? []).map((b) => <SelectItem key={b.id} value={b.id}>{b.title} — {b.author} ({b.availableCopies} on shelf)</SelectItem>)}
          </SelectContent>
        </Select>
      </Field>

      <Field label="3 · Pick a physical copy">
        {bookId === "none" ? <BlankNote>Choose a title first to list its shelf copies.</BlankNote>
          : copiesQ.loading ? <ListSkeleton rows={2} height="h-10" />
          : availableCopies.length === 0 ? <BlankNote>No AVAILABLE copies on the shelf for this title right now.</BlankNote>
          : (
            <Select value={copyId} onValueChange={setCopyId}>
              <SelectTrigger className="h-10 w-full bg-background" aria-label="Select copy">
                <SelectValue placeholder="Choose an accession number" />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {availableCopies.map((c) => <SelectItem key={c.id} value={c.id}>{c.accessionNumber}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gold/30 bg-gold-tint/40 px-3.5 py-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-gold-deep">Due back</p>
          <div className="mt-1"><DateLine>{fmtDate(duePreview)}</DateLine></div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Standard loan period: {settings.loanDays} days
          {selectedBook?.shelfLocation ? <span className="block">Shelf {selectedBook.shelfLocation}</span> : null}
        </p>
      </div>

      <Button onClick={submit} disabled={issuing || userId === "none" || copyId === "none"} className="h-11 w-full bg-navy hover:bg-navy-dark sm:w-auto">
        {issuing ? <Spinner className="mr-2" /> : <BookUp2 className="mr-2 h-4 w-4" />}
        Issue book
      </Button>
    </div>
  );
}

function IssueDialog({ open, onOpenChange, settings, onIssued }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  settings: LibSettings;
  onIssued: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto cs-scroll sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-navy">Issue a book</DialogTitle>
          <DialogDescription>Check the student&apos;s eligibility, pick a shelf copy and confirm the loan.</DialogDescription>
        </DialogHeader>
        <IssueForm settings={settings} onIssued={() => { onIssued(); onOpenChange(false); }} />
      </DialogContent>
    </Dialog>
  );
}

/* ============ Tab 1 · Overview ============ */

function OverviewTab({ data, goTab, onOpenIssue }: { data: DashboardData; goTab: (t: LibTab) => void; onOpenIssue: () => void }) {
  const { session } = useApp();
  const { stats, settings } = data;
  const firstName = (session?.name ?? "Librarian").split(" ")[0];

  const quickActions: { label: string; hint: string; icon: ReactNode; onClick: () => void }[] = [
    { label: "Issue a book", hint: "Start a new loan at the desk", icon: <BookUp2 className="h-5 w-5" />, onClick: onOpenIssue },
    { label: "Process returns", hint: "Check in borrowed copies", icon: <Undo2 className="h-5 w-5" />, onClick: () => goTab("circulation") },
    { label: "Review reservations", hint: "Approve holds and mark ready", icon: <Bookmark className="h-5 w-5" />, onClick: () => goTab("reservations") },
  ];

  const policyChips: { label: string; value: string }[] = [
    { label: "Borrow limit", value: `${settings.borrowLimit} books` },
    { label: "Loan period", value: `${settings.loanDays} days` },
    { label: "Max renewals", value: `${settings.maxRenewals}` },
    { label: "Reservation limit", value: `${settings.reservationLimit}` },
    { label: "Hold window", value: `${settings.reservationHoldDays} days` },
    { label: "Fine per day", value: `₹${settings.finePerDay}` },
    { label: "Book exchange", value: settings.exchangeEnabled ? "Enabled" : "Disabled" },
  ];

  return (
    <div className="space-y-6">
      <TabHeading title={`Welcome back, ${firstName}`} sub={`Here is the state of the library today · ${fmtDate(new Date())}`} />

      <section aria-label="Key statistics">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard icon={<BookOpen className="h-5 w-5" />} label="Titles catalogued" value={stats.totalBooks} hint={`${stats.totalCopies} physical copies`} tone="navy" />
          <StatCard icon={<CheckCircle2 className="h-5 w-5" />} label="On the shelf" value={stats.availableCopies} hint={`${stats.issuedCopies} copies issued`} tone="sage" />
          <StatCard icon={<ArrowLeftRight className="h-5 w-5" />} label="Active loans" value={stats.activeLoans} hint={`${stats.dueSoon} due within 3 days`} tone="bluegrey" />
          <StatCard icon={<AlertTriangle className="h-5 w-5" />} label="Overdue" value={stats.overdueCount} hint={`${stats.damagedLost} damaged or lost copies`} tone="terracotta" />
          <StatCard icon={<Bookmark className="h-5 w-5" />} label="Pending reservations" value={stats.pendingReservations} hint="Awaiting approval" tone="gold" />
          <StatCard icon={<Handshake className="h-5 w-5" />} label="Exchange requests" value={stats.pendingExchanges} hint="Awaiting approval" tone="bluegrey" />
          <StatCard icon={<Lightbulb className="h-5 w-5" />} label="Purchase ideas" value={stats.pendingPurchases} hint="Student suggestions" tone="gold" />
          <StatCard icon={<FileText className="h-5 w-5" />} label="Resources to review" value={stats.pendingResources} hint="Uploaded material" tone="terracotta" />
        </div>
      </section>

      <section aria-label="Quick actions">
        <div className="grid gap-4 sm:grid-cols-3">
          {quickActions.map((a) => (
            <button key={a.label} type="button" onClick={a.onClick} className="card-hover flex items-center gap-3.5 rounded-xl border border-border/80 bg-card p-4 text-left shadow-soft">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-navy text-ivory">{a.icon}</span>
              <span className="min-w-0">
                <span className="block font-display text-sm font-bold text-navy">{a.label}</span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">{a.hint}</span>
              </span>
              <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-gold-deep" />
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <PanelCard
          title="Attention needed"
          description={`${stats.overdueCount} overdue loan${stats.overdueCount === 1 ? "" : "s"} · ${stats.dueSoon} due soon`}
          action={<Button variant="outline" size="sm" className="border-gold/50 text-gold-deep hover:bg-gold/10 hover:text-gold-deep" onClick={() => goTab("circulation")}><Undo2 className="mr-1.5 h-3.5 w-3.5" /> Open returns</Button>}
        >
          {data.overdue.length === 0 ? (
            <BlankNote>No overdue loans right now — the shelves are at peace.</BlankNote>
          ) : (
            <ul className="max-h-96 space-y-3 overflow-y-auto pr-1 cs-scroll" aria-label="Overdue loans">
              {data.overdue.map((b) => (
                <li key={b.id} className="flex items-center gap-3 rounded-lg border border-border/70 bg-background px-3 py-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-terracotta/10 text-terracotta"><CircleAlert className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-navy">{b.book.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{b.user.name} · {b.user.studentProfile?.usn || b.user.loginId}</p>
                  </div>
                  <DueTone text={dueLabel(b.dueDate, daysLeftOf(b.dueDate)).text} tone="danger" />
                </li>
              ))}
            </ul>
          )}
        </PanelCard>

        <PanelCard title="Recent activity" description="Latest staff and system actions">
          {data.recentActivity.length === 0 ? (
            <BlankNote>No activity recorded yet.</BlankNote>
          ) : (
            <ul className="max-h-96 space-y-3 overflow-y-auto pr-1 cs-scroll" aria-label="Recent activity">
              {data.recentActivity.map((a) => {
                const meta = activityIcon(a.action);
                return (
                  <li key={a.id} className="flex items-start gap-3">
                    <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.cls}`}>{meta.icon}</span>
                    <div className="min-w-0 flex-1 border-b border-border/50 pb-2.5 last:border-0">
                      <p className="line-clamp-2 text-sm text-navy">{a.detail}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{a.user.name} · {a.user.role.charAt(0) + a.user.role.slice(1).toLowerCase()} · {fmtDateTime(a.createdAt)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </PanelCard>
      </div>

      <PanelCard
        title="Circulation policy"
        description="Set by administration — shown read-only in the librarian portal"
        action={<span className="flex items-center gap-1.5 text-[11px] font-medium text-bluegrey"><Settings2 className="h-3.5 w-3.5" /> Informational</span>}
      >
        <div className="flex flex-wrap gap-2">
          {policyChips.map((c) => (
            <span key={c.label} className="inline-flex items-baseline gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs">
              <span className="font-medium text-muted-foreground">{c.label}</span>
              <span className="font-semibold text-navy">{c.value}</span>
            </span>
          ))}
        </div>
      </PanelCard>
    </div>
  );
}

/* ============ Tab 2 · Circulation ============ */

function ReturnPanel({ settings, onChanged }: { settings: LibSettings; onChanged: () => void }) {
  const q = useAsyncData<StaffBorrowing[]>(() => api<List<StaffBorrowing>>("borrowings?status=ACTIVE").then((r) => r.items), []);
  const [query, setQuery] = useState("");
  const [returnTarget, setReturnTarget] = useState<StaffBorrowing | null>(null);
  const [renewingId, setRenewingId] = useState<string | null>(null);

  const loans = useMemo(() => {
    const items = q.data ?? [];
    const term = query.trim().toLowerCase();
    if (!term) return items;
    return items.filter(
      (b) =>
        b.book.title.toLowerCase().includes(term) ||
        b.user.name.toLowerCase().includes(term) ||
        b.user.loginId.toLowerCase().includes(term) ||
        (b.user.studentProfile?.usn ?? "").toLowerCase().includes(term)
    );
  }, [q.data, query]);

  const doRenew = async (id: string) => {
    setRenewingId(id);
    const ok = await runMutation(() => api(`borrowings/${id}/renew`, { method: "POST" }), "Loan renewed");
    setRenewingId(null);
    if (ok) {
      void q.refetch();
      onChanged();
    }
  };

  const doReturn = async () => {
    const target = returnTarget;
    if (!target) return;
    const holder: { data: ReturnResult | null } = { data: null };
    const ok = await runMutation(async () => {
      holder.data = await api<ReturnResult>(`borrowings/${target.id}/return`, { method: "POST" });
    });
    if (ok) {
      const res = holder.data;
      if (res && res.fine > 0) {
        toast.success(`Return recorded · Overdue ${res.overdueDays} day(s) · Fine ₹${res.fine}`);
      } else {
        toast.success("Return recorded successfully");
      }
      setReturnTarget(null);
      void q.refetch();
      onChanged();
    }
  };

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search active loans by student or title…" className="h-10 bg-background pl-9" aria-label="Search active loans" />
      </div>

      {q.loading ? <ListSkeleton rows={3} />
        : q.error ? <ErrorBox message={q.error} onRetry={q.reload} />
        : loans.length === 0 ? <BlankNote>{query ? "No active loans match your search." : "No active loans on record."}</BlankNote>
        : (
          <ul className="max-h-96 space-y-3 overflow-y-auto pr-1 cs-scroll" aria-label="Active loans">
            {loans.map((b) => {
              const left = b.daysLeft ?? daysLeftOf(b.dueDate);
              const label = dueLabel(b.dueDate, left);
              const renewBlocked = !!b.overdue || b.renewals >= settings.maxRenewals;
              return (
                <li key={b.id} className="flex items-center gap-3 rounded-lg border border-border/70 bg-background p-2.5">
                  <BookCover book={{ title: b.book.title, author: b.book.author }} className="aspect-[3/4] w-10 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-navy">{b.book.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{b.user.name} · {b.user.studentProfile?.usn || b.user.loginId} · {b.copy?.accessionNumber ?? "—"}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <DueTone text={label.text} tone={label.tone} />
                      <span className="text-[11px] text-muted-foreground">Renewed {b.renewals}/{settings.maxRenewals}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
                    <Button variant="outline" size="sm" disabled={renewBlocked || renewingId === b.id} title={renewBlocked ? (b.overdue ? "Overdue loans cannot be renewed" : "Renewal limit reached") : "Extend loan period"} onClick={() => doRenew(b.id)}>
                      {renewingId === b.id ? <Spinner className="mr-1.5" /> : <RefreshCcw className="mr-1.5 h-3.5 w-3.5" />}
                      Renew
                    </Button>
                    <Button size="sm" className="bg-navy hover:bg-navy-dark" onClick={() => setReturnTarget(b)}>
                      <Undo2 className="mr-1.5 h-3.5 w-3.5" />
                      Return
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

      <ConfirmDialog
        open={!!returnTarget}
        onOpenChange={(o) => { if (!o) setReturnTarget(null); }}
        title="Record this return?"
        description={returnTarget ? `"${returnTarget.book.title}" will be checked in from ${returnTarget.user.name} and the copy released back to the shelf.` : ""}
        confirmLabel="Record return"
        onConfirm={doReturn}
      />
    </div>
  );
}

function CirculationTab({ settings, onChanged }: { settings: LibSettings; onChanged: () => void }) {
  return (
    <div className="space-y-5">
      <TabHeading title="Circulation desk" sub="Issue new loans and check in returns. The server validates borrowing limits, overdue blockers and duplicate copies automatically." />
      <div className="grid gap-5 xl:grid-cols-2">
        <PanelCard title="Issue a book" description="Three quick steps: student, title, shelf copy">
          <IssueForm settings={settings} onIssued={onChanged} />
        </PanelCard>
        <PanelCard title="Process returns" description="Active loans across the whole library">
          <ReturnPanel settings={settings} onChanged={onChanged} />
        </PanelCard>
      </div>
    </div>
  );
}

/* ============ Tab 3 · Reservations ============ */

const RES_FILTERS = ["ALL", "PENDING", "APPROVED", "READY", "FULFILLED", "REJECTED", "CANCELLED"] as const;
type ResFilter = (typeof RES_FILTERS)[number];

function ReservationsTab({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState<ResFilter>("ALL");
  const q = useAsyncData<StaffReservation[]>(() => api<List<StaffReservation>>(`reservations?status=${status}`).then((r) => r.items), [status]);
  const [confirming, setConfirming] = useState<{ id: string; action: "approve" | "reject" | "fulfil"; title: string; description: string; destructive: boolean } | null>(null);

  const doAction = async (id: string, action: "approve" | "reject" | "ready" | "fulfil") => {
    const ok = await runMutation(
      () => api(`reservations/${id}`, { method: "PATCH", json: { action } }),
      action === "approve" ? "Reservation approved" : action === "reject" ? "Reservation rejected" : action === "ready" ? "Marked ready for pickup" : "Reservation fulfilled"
    );
    if (ok) {
      void q.refetch();
      onChanged();
    }
  };

  const items = q.data ?? [];

  return (
    <div className="space-y-5">
      <TabHeading title="Reservations" sub="Approve hold requests, mark approved holds ready on the shelf, and fulfil them at the desk." />
      <Chips value={status} onChange={setStatus} ariaLabel="Filter reservations by status" options={statusChips(RES_FILTERS)} />

      <ListFrame
        loading={q.loading}
        error={q.error}
        onRetry={q.reload}
        isEmpty={items.length === 0}
        empty={<EmptyState icon={<Bookmark className="h-6 w-6" />} title="No reservations here" hint={status === "ALL" ? "No reservation requests have been made yet." : `No ${status.toLowerCase()} reservations right now.`} />}
      >
        <div className="overflow-x-auto cs-scroll">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Student</TableHead>
                <TableHead>Book</TableHead>
                <TableHead>Requested</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><StudentTag user={r.user} /></TableCell>
                  <TableCell className="max-w-[220px]">
                    <p className="truncate text-sm font-medium text-navy">{r.book.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{r.book.author}{r.book.shelfLocation ? ` · Shelf ${r.book.shelfLocation}` : ""}</p>
                  </TableCell>
                  <TableCell>
                    <DateLine>{fmtDate(r.requestedAt)}</DateLine>
                    {r.decidedBy ? <p className="mt-1 text-[11px] text-muted-foreground">by {r.decidedBy.name}</p> : null}
                  </TableCell>
                  <TableCell><StatusBadge status={r.status} /></TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1.5">
                      {r.status === "PENDING" ? (
                        <>
                          <Button variant="outline" size="sm" className="border-sage/50 text-sage hover:bg-sage/10 hover:text-sage" onClick={() => setConfirming({ id: r.id, action: "approve", title: "Approve reservation?", description: `${r.user.name} will be notified that the hold on "${r.book.title}" is confirmed.`, destructive: false })}>
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve
                          </Button>
                          <Button variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirming({ id: r.id, action: "reject", title: "Reject reservation?", description: `The hold request for "${r.book.title}" from ${r.user.name} will be declined.`, destructive: true })}>
                            Reject
                          </Button>
                        </>
                      ) : r.status === "APPROVED" ? (
                        <Button variant="outline" size="sm" className="border-bluegrey/50 text-bluegrey hover:bg-bluegrey/10 hover:text-bluegrey" onClick={() => doAction(r.id, "ready")}>
                          Mark ready
                        </Button>
                      ) : r.status === "READY" ? (
                        <Button size="sm" className="bg-navy hover:bg-navy-dark" onClick={() => setConfirming({ id: r.id, action: "fulfil", title: "Fulfil this hold?", description: `Hand "${r.book.title}" to ${r.user.name} at the desk — the hold will be closed once issued.`, destructive: false })}>
                          Fulfil at desk
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </ListFrame>

      <ConfirmDialog
        open={!!confirming}
        onOpenChange={(o) => { if (!o) setConfirming(null); }}
        title={confirming?.title ?? ""}
        description={confirming?.description}
        confirmLabel={confirming?.action === "approve" ? "Approve" : confirming?.action === "reject" ? "Reject" : "Fulfil"}
        destructive={confirming?.destructive ?? false}
        onConfirm={async () => { if (confirming) await doAction(confirming.id, confirming.action); }}
      />
    </div>
  );
}

/* ============ Tab 4 · Exchange requests ============ */

const EX_FILTERS = ["ALL", "PENDING", "APPROVED", "COMPLETED", "REJECTED"] as const;
type ExFilter = (typeof EX_FILTERS)[number];

function ExchangesTab({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState<ExFilter>("ALL");
  const q = useAsyncData<ExchangeRow[]>(() => api<List<ExchangeRow>>(`exchanges?status=${status}`).then((r) => r.items), [status]);
  const [confirming, setConfirming] = useState<{ id: string; action: "approve" | "reject" | "complete"; offered: string; requester: string } | null>(null);

  const doAction = async (id: string, action: "approve" | "reject" | "complete") => {
    const ok = await runMutation(
      () => api(`exchanges/${id}`, { method: "PATCH", json: { action } }),
      action === "approve" ? "Exchange approved" : action === "reject" ? "Exchange rejected" : "Exchange completed"
    );
    if (ok) {
      void q.refetch();
      onChanged();
    }
  };

  const items = q.data ?? [];

  return (
    <div className="space-y-5">
      <TabHeading title="Exchange requests" sub="Student-to-student swap offers awaiting your supervision." />
      <div className="flex items-start gap-2.5 rounded-lg border border-bluegrey/30 bg-bluegrey-tint px-4 py-3">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-bluegrey" />
        <p className="text-sm text-bluegrey">Exchanges are librarian-supervised; students cannot swap books without your approval.</p>
      </div>
      <Chips value={status} onChange={setStatus} ariaLabel="Filter exchanges by status" options={statusChips(EX_FILTERS)} />

      {q.loading ? <ListSkeleton rows={4} />
        : q.error ? <ErrorBox message={q.error} onRetry={q.reload} />
        : items.length === 0 ? <EmptyState icon={<Handshake className="h-6 w-6" />} title="No exchange requests" hint={status === "ALL" ? "No swap offers have been submitted yet." : `No ${status.toLowerCase()} exchanges right now.`} />
        : (
          <div className="space-y-3">
            {items.map((ex) => (
              <article key={ex.id} className="card-hover rounded-xl border border-border/80 bg-card p-4 shadow-soft">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                    <span className="max-w-[240px] truncate rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium text-navy" title={ex.offeredBook.title}>{ex.offeredBook.title}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-gold-deep" />
                    <span className="max-w-[240px] truncate rounded-lg border border-gold/40 bg-gold/10 px-3 py-1.5 text-sm font-medium text-navy" title={ex.requestedBook?.title ?? ""}>{ex.requestedBook?.title ?? "Any title"}</span>
                  </div>
                  <StatusBadge status={ex.status} />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <StudentTag user={ex.user} />
                    <DateLine>{fmtDate(ex.createdAt)}</DateLine>
                    {ex.decidedBy ? <span>Decided by {ex.decidedBy.name}</span> : null}
                  </div>
                  <div className="flex gap-1.5">
                    {ex.status === "PENDING" ? (
                      <>
                        <Button variant="outline" size="sm" className="border-sage/50 text-sage hover:bg-sage/10 hover:text-sage" onClick={() => setConfirming({ id: ex.id, action: "approve", offered: ex.offeredBook.title, requester: ex.user.name })}>
                          <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve
                        </Button>
                        <Button variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirming({ id: ex.id, action: "reject", offered: ex.offeredBook.title, requester: ex.user.name })}>
                          Reject
                        </Button>
                      </>
                    ) : ex.status === "APPROVED" ? (
                      <Button size="sm" className="bg-navy hover:bg-navy-dark" onClick={() => setConfirming({ id: ex.id, action: "complete", offered: ex.offeredBook.title, requester: ex.user.name })}>
                        Complete swap
                      </Button>
                    ) : null}
                  </div>
                </div>
                {ex.note ? <p className="mt-3 rounded-lg bg-muted/50 px-3 py-2 text-xs italic text-muted-foreground">“{ex.note}”</p> : null}
              </article>
            ))}
          </div>
        )}

      <ConfirmDialog
        open={!!confirming}
        onOpenChange={(o) => { if (!o) setConfirming(null); }}
        title={confirming?.action === "complete" ? "Complete this exchange?" : confirming?.action === "approve" ? "Approve this exchange?" : "Reject this exchange?"}
        description={
          confirming
            ? confirming.action === "complete"
              ? `Confirm that "${confirming.offered}" and the requested copy have been physically swapped for ${confirming.requester}.`
              : confirming.action === "approve"
                ? `${confirming.requester} will be asked to visit the desk to complete the swap involving "${confirming.offered}".`
                : `The swap offer "${confirming.offered}" from ${confirming.requester} will be declined.`
            : ""
        }
        confirmLabel={confirming?.action === "complete" ? "Complete" : confirming?.action === "approve" ? "Approve" : "Reject"}
        destructive={confirming?.action === "reject"}
        onConfirm={async () => { if (confirming) await doAction(confirming.id, confirming.action); }}
      />
    </div>
  );
}

/* ============ Tab 5 · Purchase suggestions ============ */

const PR_FILTERS = ["ALL", "PENDING", "APPROVED", "REJECTED"] as const;
type PrFilter = (typeof PR_FILTERS)[number];

function PurchasesTab({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState<PrFilter>("ALL");
  const q = useAsyncData<PurchaseRow[]>(() => api<List<PurchaseRow>>(`purchase-requests?status=${status}`).then((r) => r.items), [status]);
  const [deciding, setDeciding] = useState<PurchaseRow | null>(null);
  const [note, setNote] = useState("");

  const decide = async (target: PurchaseRow, next: "APPROVED" | "REJECTED") => {
    const ok = await runMutation(
      () => api(`purchase-requests/${target.id}`, { method: "PATCH", json: { status: next, adminNote: note.trim() || undefined } }),
      next === "APPROVED" ? "Suggestion approved" : "Suggestion rejected"
    );
    if (ok) {
      setDeciding(null);
      setNote("");
      void q.refetch();
      onChanged();
    }
  };

  const items = q.data ?? [];

  return (
    <div className="space-y-5">
      <TabHeading title="Purchase suggestions" sub="Books students have asked the library to acquire." />
      <Chips value={status} onChange={setStatus} ariaLabel="Filter purchase suggestions by status" options={statusChips(PR_FILTERS)} />

      {q.loading ? <ListSkeleton rows={4} />
        : q.error ? <ErrorBox message={q.error} onRetry={q.reload} />
        : items.length === 0 ? <EmptyState icon={<Lightbulb className="h-6 w-6" />} title="No suggestions" hint={status === "ALL" ? "No purchase suggestions have been submitted yet." : `No ${status.toLowerCase()} suggestions right now.`} />
        : (
          <div className="space-y-3">
            {items.map((p) => (
              <article key={p.id} className="card-hover rounded-xl border border-border/80 bg-card p-4 shadow-soft">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-sm font-bold text-navy">{p.title}</h3>
                      <Badge variant="outline" className="border-bluegrey/30 bg-bluegrey-tint text-[10px] text-bluegrey">{p.subject}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{p.author}{p.isbn ? ` · ISBN ${p.isbn}` : ""}</p>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <p className="mt-3 rounded-lg bg-muted/50 px-3 py-2 text-sm leading-relaxed text-muted-foreground">{p.reason}</p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <StudentTag user={p.user} />
                    <DateLine>{fmtDate(p.createdAt)}</DateLine>
                    {p.decidedBy ? <span>Decided by {p.decidedBy.name}</span> : null}
                  </div>
                  {p.status === "PENDING" ? (
                    <Button variant="outline" size="sm" className="border-gold/50 text-gold-deep hover:bg-gold/10 hover:text-gold-deep" onClick={() => { setNote(""); setDeciding(p); }}>
                      <ClipboardList className="mr-1.5 h-3.5 w-3.5" /> Review decision
                    </Button>
                  ) : p.adminNote ? (
                    <p className="max-w-[260px] truncate text-[11px] italic text-muted-foreground" title={p.adminNote}>Note: {p.adminNote}</p>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}

      <Dialog open={!!deciding} onOpenChange={(o) => { if (!o) setDeciding(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-navy">Decide purchase suggestion</DialogTitle>
            <DialogDescription>{deciding ? `"${deciding.title}" — ${deciding.author}` : ""}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              <span className="font-medium text-navy">Student&apos;s reason:</span> {deciding?.reason}
            </div>
            <Field label="Note to the student (optional)">
              <Textarea id="pr-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Approved — ordered for next semester's shelf." />
            </Field>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setDeciding(null)}>Close</Button>
            {deciding ? (
              <>
                <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => decide(deciding, "REJECTED")}>
                  Reject
                </Button>
                <Button className="bg-sage text-white hover:bg-sage/90" onClick={() => decide(deciding, "APPROVED")}>
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve
                </Button>
              </>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ============ Tab 6 · Book management ============ */

function BookFormFields({ book, onClose, onSaved }: {
  book?: BookSummary | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const catsQ = useAsyncData<CategoryRow[]>(() => api<OverviewData>("public/overview").then((d) => d.categories), []);
  const deptsQ = useAsyncData<Department[]>(() => api<List<Department>>("departments").then((r) => r.items), []);
  const [form, setForm] = useState({
    title: book?.title ?? "",
    author: book?.author ?? "",
    isbn: book?.isbn ?? "",
    publisher: book?.publisher ?? "",
    description: book?.description ?? "",
    categoryId: book?.category?.id ?? "none",
    departmentId: book?.department?.id ?? "none",
    subjectId: book?.subject?.id ?? "none",
    shelfLocation: book?.shelfLocation ?? "",
    edition: book?.edition ?? "",
    copies: "1",
  });
  const deptId = form.departmentId !== "none" ? form.departmentId : "";
  const subsQ = useAsyncData<SubjectRow[]>(
    () => (deptId ? api<List<SubjectRow>>(`subjects?departmentId=${deptId}`).then((r) => r.items) : Promise.resolve([])),
    [deptId]
  );
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [key]: v }));

  const submit = async () => {
    setSaving(true);
    const payload = {
      title: form.title.trim(),
      author: form.author.trim(),
      isbn: form.isbn.trim(),
      publisher: form.publisher.trim(),
      description: form.description.trim(),
      categoryId: form.categoryId === "none" ? "" : form.categoryId,
      departmentId: form.departmentId === "none" ? null : form.departmentId,
      subjectId: form.subjectId === "none" ? null : form.subjectId,
      shelfLocation: form.shelfLocation.trim(),
      edition: form.edition.trim() || null,
      ...(book ? {} : { copies: Math.max(1, parseInt(form.copies, 10) || 1) }),
    };
    const ok = await runMutation(
      () => (book ? api(`books/${book.id}`, { method: "PUT", json: payload }) : api("books", { method: "POST", json: payload })),
      book ? "Book updated" : "Book added to the catalogue"
    );
    setSaving(false);
    if (ok) {
      onClose();
      onSaved();
    }
  };

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title *" span><Input id="bk-title" value={form.title} onChange={(e) => set("title")(e.target.value)} placeholder="Full book title" /></Field>
          <Field label="Author *"><Input id="bk-author" value={form.author} onChange={(e) => set("author")(e.target.value)} placeholder="Author name" /></Field>
          <Field label="ISBN *"><Input id="bk-isbn" value={form.isbn} onChange={(e) => set("isbn")(e.target.value)} placeholder="e.g. 978-93-5257-090-5" /></Field>
          <Field label="Publisher *"><Input id="bk-publisher" value={form.publisher} onChange={(e) => set("publisher")(e.target.value)} placeholder="Publisher" /></Field>
          <Field label="Edition"><Input id="bk-edition" value={form.edition} onChange={(e) => set("edition")(e.target.value)} placeholder="e.g. 5th" /></Field>
          <Field label="Category *">
            <Select value={form.categoryId} onValueChange={set("categoryId")} disabled={catsQ.loading}>
              <SelectTrigger className="w-full bg-background" aria-label="Category"><SelectValue placeholder={catsQ.loading ? "Loading…" : "Choose category"} /></SelectTrigger>
              <SelectContent className="max-h-60">
                {(catsQ.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Department">
            <Select value={form.departmentId} onValueChange={set("departmentId")} disabled={deptsQ.loading}>
              <SelectTrigger className="w-full bg-background" aria-label="Department"><SelectValue placeholder={deptsQ.loading ? "Loading…" : "Optional"} /></SelectTrigger>
              <SelectContent className="max-h-60">
                <SelectItem value="none">None</SelectItem>
                {(deptsQ.data ?? []).map((d) => <SelectItem key={d.id} value={d.id}>{d.code} — {d.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Subject">
            {deptId === "" ? <BlankNote>Select a department to load its subjects.</BlankNote> : (
              <Select value={form.subjectId} onValueChange={set("subjectId")} disabled={subsQ.loading}>
                <SelectTrigger className="w-full bg-background" aria-label="Subject"><SelectValue placeholder={subsQ.loading ? "Loading…" : "Optional"} /></SelectTrigger>
                <SelectContent className="max-h-60">
                  <SelectItem value="none">None</SelectItem>
                  {(subsQ.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.code} — {s.name} (Sem {s.semester})</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="Shelf location *"><Input id="bk-shelf" value={form.shelfLocation} onChange={(e) => set("shelfLocation")(e.target.value)} placeholder="e.g. CS-A3" /></Field>
          {!book ? <Field label="Number of copies *"><Input id="bk-copies" type="number" min={1} max={50} value={form.copies} onChange={(e) => set("copies")(e.target.value)} /></Field> : null}
          <Field label="Description *" span><Textarea id="bk-desc" rows={3} value={form.description} onChange={(e) => set("description")(e.target.value)} placeholder="Short summary (at least 10 characters)" /></Field>
        </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button className="bg-navy hover:bg-navy-dark" onClick={submit} disabled={saving || form.categoryId === "none"}>
          {saving ? <Spinner className="mr-2" /> : null}
          {book ? "Save changes" : "Add book"}
        </Button>
      </DialogFooter>
    </>
  );
}

function BookFormDialog({ open, onOpenChange, book, onSaved }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  book?: BookSummary | null;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto cs-scroll sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display text-navy">{book ? "Edit book record" : "Add a new book"}</DialogTitle>
          <DialogDescription>
            {book ? "Update catalogue details for this title. Copies are managed separately." : "New titles start with physical copies numbered automatically."}
          </DialogDescription>
        </DialogHeader>
        <BookFormFields book={book} onClose={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}

function CopiesDialog({ target, onClose, onChanged }: {
  target: { id: string; title: string } | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const q = useAsyncData<CopiesData | null>(() => (target ? api<CopiesData>(`books/${target.id}/copies`) : Promise.resolve(null)), [target?.id]);
  const [addCount, setAddCount] = useState("1");
  const [adding, setAdding] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CopyRow | null>(null);

  const addCopies = async () => {
    if (!target) return;
    setAdding(true);
    const ok = await runMutation(() => api("copies", { method: "POST", json: { bookId: target.id, count: Math.max(1, parseInt(addCount, 10) || 1) } }), "Copies added");
    setAdding(false);
    if (ok) {
      setAddCount("1");
      void q.refetch();
      onChanged();
    }
  };

  const setStatus = async (copy: CopyRow, status: string) => {
    const ok = await runMutation(
      () => api(`copies/${copy.id}`, { method: "PATCH", json: { status } }),
      `Copy ${copy.accessionNumber} marked ${status.toLowerCase()}`
    );
    if (ok) {
      void q.refetch();
      onChanged();
    }
  };

  const deleteCopy = async () => {
    const copy = deleteTarget;
    if (!copy) return;
    const ok = await runMutation(() => api(`copies/${copy.id}`, { method: "DELETE" }), `Copy ${copy.accessionNumber} removed`);
    if (ok) {
      setDeleteTarget(null);
      void q.refetch();
      onChanged();
    }
  };

  const copies = q.data?.copies ?? [];

  return (
    <>
      <Dialog open={!!target} onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto cs-scroll sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-navy">Copies — {target?.title}</DialogTitle>
            <DialogDescription>Track each physical copy, add stock, and flag damaged or lost items.</DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-background p-3">
            <Field label="Add copies">
              <Input id="copy-count" type="number" min={1} max={20} value={addCount} onChange={(e) => setAddCount(e.target.value)} className="bg-background" />
            </Field>
            <Button className="bg-navy hover:bg-navy-dark" onClick={addCopies} disabled={adding}>
              {adding ? <Spinner className="mr-2" /> : <PackagePlus className="mr-2 h-4 w-4" />}
              Add
            </Button>
          </div>

          {q.loading ? <ListSkeleton rows={3} height="h-12" />
            : q.error ? <ErrorBox message={q.error} onRetry={q.reload} />
            : copies.length === 0 ? <BlankNote>No copies registered for this title yet.</BlankNote>
            : (
              <ul className="max-h-[50vh] space-y-2 overflow-y-auto pr-1 cs-scroll" aria-label="Copy list">
                {copies.map((c) => {
                  const holder = c.borrowings?.[0]?.user;
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-2.5 rounded-lg border border-border/70 bg-background px-3 py-2.5">
                      <span className="font-mono text-xs font-semibold text-navy">{c.accessionNumber}</span>
                      <StatusBadge status={c.status} />
                      {c.status === "ISSUED" && holder ? <span className="text-[11px] text-muted-foreground">with {holder.name} ({holder.loginId})</span> : null}
                      <div className="ml-auto flex items-center gap-1.5">
                        <Select value={c.status} onValueChange={(v) => setStatus(c, v)} disabled={c.status === "ISSUED"}>
                          <SelectTrigger className="h-8 w-[140px] bg-background text-xs" aria-label={`Change status of copy ${c.accessionNumber}`}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {COPY_EDITABLE_STATUSES.map((s) => <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <Button variant="outline" size="icon" className="h-8 w-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" aria-label={`Delete copy ${c.accessionNumber}`} onClick={() => setDeleteTarget(c)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Delete this copy?"
        description={deleteTarget ? `Accession ${deleteTarget.accessionNumber} will be permanently removed from the catalogue.` : ""}
        confirmLabel="Delete copy"
        destructive
        onConfirm={deleteCopy}
      />
    </>
  );
}

function BooksTab({ onChanged }: { onChanged: () => void }) {
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query);
  const [page, setPage] = useState(1);
  const q = useAsyncData<BooksPage>(() => api<BooksPage>(`books?query=${encodeURIComponent(debounced.trim())}&page=${page}&perPage=10`), [debounced, page]);

  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<BookSummary | null>(null);
  const [copiesTarget, setCopiesTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BookSummary | null>(null);

  const doDelete = async () => {
    const book = deleteTarget;
    if (!book) return;
    const ok = await runMutation(() => api(`books/${book.id}`, { method: "DELETE" }), `"${book.title}" removed from catalogue`);
    if (ok) {
      setDeleteTarget(null);
      void q.refetch();
      onChanged();
    }
  };

  const items = q.data?.items ?? [];
  const totalPages = q.data?.totalPages ?? 1;
  const refresh = () => { void q.refetch(); onChanged(); };

  return (
    <div className="space-y-5">
      <TabHeading
        title="Book management"
        sub="Search the catalogue, manage physical copies, and keep records current."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="border-teal-action/40 text-teal-action hover:bg-teal-tint" onClick={() => setImportOpen(true)}>
              <BookOpen className="mr-2 h-4 w-4" /> Import (Google Books / CSV)
            </Button>
            <Button className="bg-navy hover:bg-navy-dark" onClick={() => setAddOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Add Book
            </Button>
          </div>
        }
      />

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder="Search by title, author, ISBN, subject…" className="h-10 bg-background pl-9" aria-label="Search catalogue" />
      </div>

      <ListFrame
        loading={q.loading}
        error={q.error}
        onRetry={q.reload}
        isEmpty={items.length === 0}
        empty={<EmptyState icon={<LibraryBig className="h-6 w-6" />} title="No books found" hint={query ? `Nothing matched “${query}”.` : "The catalogue is empty — add the first title."} action={<Button className="bg-navy hover:bg-navy-dark" onClick={() => setAddOpen(true)}><Plus className="mr-2 h-4 w-4" /> Add Book</Button>} />}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-4 py-3">
            <p className="text-xs text-muted-foreground">{q.data?.total ?? 0} titles</p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
              <span className="text-xs text-muted-foreground">Page {page} of {totalPages}</span>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        }
      >
        <div className="overflow-x-auto cs-scroll">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Title</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Availability</TableHead>
                <TableHead>Shelf</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="max-w-[260px]">
                    <p className="truncate text-sm font-medium text-navy">{b.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{b.author}</p>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{b.category?.name ?? "—"}</TableCell>
                  <TableCell><AvailabilityBadge available={b.availableCopies} total={b.totalCopies} /></TableCell>
                  <TableCell className="text-sm text-muted-foreground">{b.shelfLocation ?? "—"}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button variant="outline" size="icon" className="h-8 w-8" aria-label={`View copies of ${b.title}`} title="View copies" onClick={() => setCopiesTarget({ id: b.id, title: b.title })}>
                        <Layers className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="outline" size="icon" className="h-8 w-8" aria-label={`Edit ${b.title}`} title="Edit book" onClick={() => setEditTarget(b)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="outline" size="icon" className="h-8 w-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" aria-label={`Delete ${b.title}`} title="Delete book" onClick={() => setDeleteTarget(b)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </ListFrame>

      <BookFormDialog open={addOpen} onOpenChange={setAddOpen} onSaved={refresh} />
      <GoogleBooksImporter open={importOpen} onOpenChange={setImportOpen} onImported={refresh} />
      <BookFormDialog open={!!editTarget} onOpenChange={(o) => { if (!o) setEditTarget(null); }} book={editTarget} onSaved={refresh} />
      <CopiesDialog target={copiesTarget} onClose={() => setCopiesTarget(null)} onChanged={onChanged} />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Delete this book?"
        description={deleteTarget ? `"${deleteTarget.title}" and all of its copies will be permanently removed. Titles with active loans cannot be deleted.` : ""}
        confirmLabel="Delete book"
        destructive
        onConfirm={doDelete}
      />
    </div>
  );
}

/* ============ Tab 7 · Digital resources ============ */

const RS_FILTERS = ["PENDING", "APPROVED", "REJECTED", "ARCHIVED", "ALL"] as const;
type RsFilter = (typeof RS_FILTERS)[number];

function ResourcesTab({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState<RsFilter>("PENDING");
  const q = useAsyncData<Resource[]>(() => api<List<Resource>>(`resources?status=${status}`).then((r) => r.items), [status]);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<Resource | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Resource | null>(null);

  const doPatch = async (r: Resource, next: string, reviewNote?: string, msg?: string) => {
    const ok = await runMutation(() => api(`resources/${r.id}`, { method: "PATCH", json: { status: next, reviewNote } }), msg ?? `Resource ${next.toLowerCase()}`);
    if (ok) {
      void q.refetch();
      onChanged();
    }
  };

  const doReject = async () => {
    const target = rejectTarget;
    if (!target) return;
    await doPatch(target, "REJECTED", rejectNote.trim() || undefined, "Resource rejected with review note");
    setRejectTarget(null);
    setRejectNote("");
  };

  const doDelete = async () => {
    const target = deleteTarget;
    if (!target) return;
    const ok = await runMutation(() => api(`resources/${target.id}`, { method: "DELETE" }), "Resource deleted");
    if (ok) {
      setDeleteTarget(null);
      void q.refetch();
      onChanged();
    }
  };

  const items = q.data ?? [];

  return (
    <div className="space-y-5">
      <TabHeading
        title="Digital resources"
        sub="Review uploaded study material before it goes live to students."
        actions={<Button className="bg-navy hover:bg-navy-dark" onClick={() => setAddOpen(true)}><Plus className="mr-2 h-4 w-4" /> Add resource</Button>}
      />
      <Chips value={status} onChange={setStatus} ariaLabel="Filter resources by status" options={statusChips(RS_FILTERS)} />

      {q.loading ? <ListSkeleton rows={4} />
        : q.error ? <ErrorBox message={q.error} onRetry={q.reload} />
        : items.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-6 w-6" />}
            title="Nothing in this queue"
            hint={status === "ALL" ? "No digital resources exist yet." : `No ${status.toLowerCase()} resources right now.`}
            action={<Button variant="outline" className="border-gold/50 text-gold-deep hover:bg-gold/10 hover:text-gold-deep" onClick={() => setAddOpen(true)}><Plus className="mr-2 h-4 w-4" /> Add resource</Button>}
          />
        ) : (
          <div className="space-y-3">
            {items.map((r) => (
              <article key={r.id} className="card-hover rounded-xl border border-border/80 bg-card p-4 shadow-soft">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <ResourceTypeBadge type={r.type} />
                      {r.status === "APPROVED" ? <VerifiedBadge verifier={r.verifiedBy?.name} /> : <StatusBadge status={r.status} />}
                    </div>
                    <h3 className="mt-1.5 font-display text-sm font-bold text-navy">{r.title}</h3>
                    <p className="mt-0.5 line-clamp-2 max-w-2xl text-xs text-muted-foreground">{r.description}</p>
                  </div>
                  {r.link ? (
                    <a href={r.link} target="_blank" rel="noreferrer" className="shrink-0">
                      <Button variant="outline" size="sm" className="border-bluegrey/40 text-bluegrey hover:bg-bluegrey/10 hover:text-bluegrey">
                        <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Open
                      </Button>
                    </a>
                  ) : null}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {r.subject ? <span>{r.subject.code} · {r.subject.name}</span> : null}
                  <span>Sem {r.semester}</span>
                  {r.department ? <span>{r.department.code}</span> : null}
                  {r.module ? <span>Module {r.module}</span> : null}
                  {r.uploadedBy ? <span>Uploaded by {r.uploadedBy.name}</span> : null}
                  {typeof r.views === "number" ? <span>{r.views} views</span> : null}
                  <DateLine>{fmtDate(r.createdAt)}</DateLine>
                </div>
                {r.reviewNote ? <p className="mt-2 rounded-lg bg-muted/50 px-3 py-1.5 text-xs italic text-muted-foreground">Review note: {r.reviewNote}</p> : null}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {r.status === "PENDING" ? (
                    <>
                      <Button variant="outline" size="sm" className="border-sage/50 text-sage hover:bg-sage/10 hover:text-sage" onClick={() => doPatch(r, "APPROVED", undefined, "Resource approved and visible to students")}>
                        <ShieldCheck className="mr-1 h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => { setRejectNote(""); setRejectTarget(r); }}>
                        Reject
                      </Button>
                    </>
                  ) : null}
                  {r.status === "APPROVED" || r.status === "PENDING" ? (
                    <Button variant="outline" size="sm" onClick={() => doPatch(r, "ARCHIVED", undefined, "Resource archived")}>Archive</Button>
                  ) : null}
                  {r.status === "ARCHIVED" ? (
                    <Button variant="outline" size="sm" className="border-sage/50 text-sage hover:bg-sage/10 hover:text-sage" onClick={() => doPatch(r, "APPROVED", undefined, "Resource restored")}>
                      Restore
                    </Button>
                  ) : null}
                  <Button variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setDeleteTarget(r)}>
                    <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}

      <Dialog open={!!rejectTarget} onOpenChange={(o) => { if (!o) setRejectTarget(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-navy">Reject resource</DialogTitle>
            <DialogDescription>{rejectTarget ? `"${rejectTarget.title}" will be hidden from students.` : ""}</DialogDescription>
          </DialogHeader>
          <Field label="Review note (optional)">
            <Textarea id="rs-note" rows={3} value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="Tell the uploader why it was rejected…" />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button className="bg-destructive text-white hover:bg-destructive/90" onClick={doReject}>Reject resource</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AddResourceDialog open={addOpen} onOpenChange={setAddOpen} onSaved={() => { void q.refetch(); onChanged(); }} />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Delete this resource?"
        description={deleteTarget ? `"${deleteTarget.title}" will be permanently removed for everyone.` : ""}
        confirmLabel="Delete resource"
        destructive
        onConfirm={doDelete}
      />
    </div>
  );
}

function AddResourceFields({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const deptsQ = useAsyncData<Department[]>(() => api<List<Department>>("departments").then((r) => r.items), []);
  const [form, setForm] = useState({
    title: "", description: "", type: "NOTES", departmentId: "none", semester: "1", subjectId: "none", module: "", link: "", status: "PENDING",
  });
  const deptId = form.departmentId !== "none" ? form.departmentId : "";
  const subsQ = useAsyncData<SubjectRow[]>(
    () => (deptId ? api<List<SubjectRow>>(`subjects?departmentId=${deptId}`).then((r) => r.items) : Promise.resolve([])),
    [deptId]
  );
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [key]: v }));

  const submit = async () => {
    setSaving(true);
    const ok = await runMutation(
      () => api("resources", {
        method: "POST",
        json: {
          title: form.title.trim(),
          description: form.description.trim(),
          type: form.type,
          departmentId: form.departmentId === "none" ? "" : form.departmentId,
          semester: parseInt(form.semester, 10) || 1,
          subjectId: form.subjectId === "none" ? undefined : form.subjectId,
          module: form.module.trim() || undefined,
          link: form.link.trim(),
          status: form.status,
        },
      }),
      "Resource published"
    );
    setSaving(false);
    if (ok) {
      onClose();
      onSaved();
    }
  };

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title *" span><Input id="rs-title" value={form.title} onChange={(e) => set("title")(e.target.value)} placeholder="e.g. Data Structures — Unit 3 notes" /></Field>
          <Field label="Description *" span><Textarea id="rs-desc" rows={2} value={form.description} onChange={(e) => set("description")(e.target.value)} placeholder="What does this material cover? (at least 10 characters)" /></Field>
          <Field label="Type *">
            <Select value={form.type} onValueChange={set("type")}>
              <SelectTrigger className="w-full bg-background" aria-label="Resource type"><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-60">
                {RESOURCE_TYPE_OPTIONS.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Semester *">
            <Select value={form.semester} onValueChange={set("semester")}>
              <SelectTrigger className="w-full bg-background" aria-label="Semester"><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-60">
                {SEMESTERS.map((s) => <SelectItem key={s} value={String(s)}>Semester {s}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Department *">
            <Select value={form.departmentId} onValueChange={(v) => { set("departmentId")(v); set("subjectId")("none"); }} disabled={deptsQ.loading}>
              <SelectTrigger className="w-full bg-background" aria-label="Department"><SelectValue placeholder={deptsQ.loading ? "Loading…" : "Choose department"} /></SelectTrigger>
              <SelectContent className="max-h-60">
                {(deptsQ.data ?? []).map((d) => <SelectItem key={d.id} value={d.id}>{d.code} — {d.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Subject">
            {deptId === "" ? <BlankNote>Choose a department first.</BlankNote> : (
              <Select value={form.subjectId} onValueChange={set("subjectId")} disabled={subsQ.loading}>
                <SelectTrigger className="w-full bg-background" aria-label="Subject"><SelectValue placeholder={subsQ.loading ? "Loading…" : "Optional"} /></SelectTrigger>
                <SelectContent className="max-h-60">
                  <SelectItem value="none">None</SelectItem>
                  {(subsQ.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.code} — {s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="Module"><Input id="rs-module" value={form.module} onChange={(e) => set("module")(e.target.value)} placeholder="e.g. Module 2" /></Field>
          <Field label="Publish as">
            <Select value={form.status} onValueChange={set("status")}>
              <SelectTrigger className="w-full bg-background" aria-label="Publish status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="PENDING">Pending review</SelectItem>
                <SelectItem value="APPROVED">Approved (live)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="File link or URL *" span><Input id="rs-link" value={form.link} onChange={(e) => set("link")(e.target.value)} placeholder="https://…" /></Field>
        </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button className="bg-navy hover:bg-navy-dark" onClick={submit} disabled={saving || form.departmentId === "none"}>
          {saving ? <Spinner className="mr-2" /> : null}
          Publish resource
        </Button>
      </DialogFooter>
    </>
  );
}

function AddResourceDialog({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto cs-scroll sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-navy">Add digital resource</DialogTitle>
          <DialogDescription>Publish material directly — resources added as Approved appear immediately.</DialogDescription>
        </DialogHeader>
        {open ? <AddResourceFields onClose={() => onOpenChange(false)} onSaved={onSaved} /> : null}
      </DialogContent>
    </Dialog>
  );
}

/* ============ Tab 8 · Question papers ============ */

function QPapersTab() {
  const deptsQ = useAsyncData<Department[]>(() => api<List<Department>>("departments").then((r) => r.items), []);
  const [deptId, setDeptId] = useState("all");
  const [subjectId, setSubjectId] = useState("all");
  const [year, setYear] = useState("");
  const debYear = useDebounced(year);

  const subsQ = useAsyncData<SubjectRow[]>(
    () => api<List<SubjectRow>>(deptId === "all" ? "subjects" : `subjects?departmentId=${deptId}`).then((r) => r.items),
    [deptId]
  );

  // Reset the subject filter when the department changes (adjusting state during render,
  // per React's "you might not need an effect" guidance).
  const [lastDept, setLastDept] = useState(deptId);
  if (lastDept !== deptId) {
    setLastDept(deptId);
    setSubjectId("all");
  }

  const q = useAsyncData<QPaper[]>(() => {
    const p = new URLSearchParams();
    if (deptId !== "all") p.set("departmentId", deptId);
    if (subjectId !== "all") p.set("subjectId", subjectId);
    if (debYear.trim()) p.set("year", debYear.trim());
    const qs = p.toString();
    return api<List<QPaper>>(`question-papers${qs ? `?${qs}` : ""}`).then((r) => r.items);
  }, [deptId, subjectId, debYear]);

  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<QPaper | null>(null);

  const doDelete = async () => {
    const target = deleteTarget;
    if (!target) return;
    const ok = await runMutation(() => api(`question-papers/${target.id}`, { method: "DELETE" }), "Question paper deleted");
    if (ok) {
      setDeleteTarget(null);
      void q.refetch();
    }
  };

  const items = q.data ?? [];

  return (
    <div className="space-y-5">
      <TabHeading
        title="Question papers"
        sub="Maintain the previous-year paper bank students revise from."
        actions={<Button className="bg-navy hover:bg-navy-dark" onClick={() => setAddOpen(true)}><Plus className="mr-2 h-4 w-4" /> Add paper</Button>}
      />

      <div className="grid gap-3 rounded-xl border border-border/80 bg-card p-4 shadow-soft sm:grid-cols-3">
        <Field label="Department">
          <Select value={deptId} onValueChange={setDeptId} disabled={deptsQ.loading}>
            <SelectTrigger className="w-full bg-background" aria-label="Filter by department"><SelectValue placeholder={deptsQ.loading ? "Loading…" : "All departments"} /></SelectTrigger>
            <SelectContent className="max-h-60">
              <SelectItem value="all">All departments</SelectItem>
              {(deptsQ.data ?? []).map((d) => <SelectItem key={d.id} value={d.id}>{d.code} — {d.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Subject">
          <Select value={subjectId} onValueChange={setSubjectId} disabled={subsQ.loading}>
            <SelectTrigger className="w-full bg-background" aria-label="Filter by subject"><SelectValue placeholder={subsQ.loading ? "Loading…" : "All subjects"} /></SelectTrigger>
            <SelectContent className="max-h-60">
              <SelectItem value="all">All subjects</SelectItem>
              {(subsQ.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.code} — {s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Year"><Input id="qp-year" inputMode="numeric" placeholder="e.g. 2023" value={year} onChange={(e) => setYear(e.target.value)} className="bg-background" /></Field>
      </div>

      {q.loading ? <ListSkeleton rows={4} />
        : q.error ? <ErrorBox message={q.error} onRetry={q.reload} />
        : items.length === 0 ? <EmptyState icon={<ScrollText className="h-6 w-6" />} title="No papers match" hint="Adjust the filters or add a new question paper to the bank." />
        : (
          <div className="grid gap-3 md:grid-cols-2">
            {items.map((p) => (
              <article key={p.id} className="card-hover rounded-xl border border-border/80 bg-card p-4 shadow-soft">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge className="border-0 bg-navy text-[10px] font-semibold text-ivory">{p.year}</Badge>
                      <Badge variant="outline" className="border-border bg-background text-[10px] text-muted-foreground">{p.scheme}</Badge>
                      <Badge variant="outline" className="border-gold/40 bg-gold/10 text-[10px] text-gold-deep">
                        {p.examType === "FINAL" ? "Final Exam" : p.examType === "MODEL" ? "Model Paper" : "Internal Exam"}
                      </Badge>
                    </div>
                    <h3 className="mt-2 font-display text-sm font-bold leading-snug text-navy">{p.subject.code} — {p.subject.name}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">{p.department?.code ?? "—"} · Semester {p.semester}</p>
                  </div>
                  <Button variant="outline" size="icon" className="h-8 w-8 shrink-0 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" aria-label={`Delete ${p.year} ${p.subject.code} paper`} onClick={() => setDeleteTarget(p)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <p className="mt-2 line-clamp-2 text-xs text-muted-foreground"><span className="font-medium text-navy">Topics:</span> {p.topics}</p>
                <a href={p.link} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-bluegrey hover:text-navy">
                  <ExternalLink className="h-3.5 w-3.5" /> Open paper
                </a>
              </article>
            ))}
          </div>
        )}

      <AddQPDialog open={addOpen} onOpenChange={setAddOpen} subjects={subsQ.data ?? []} subjectsLoading={subsQ.loading} onSaved={() => void q.refetch()} />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Delete this paper?"
        description={deleteTarget ? `${deleteTarget.year} ${deleteTarget.examType} paper for ${deleteTarget.subject.code} will be removed from the bank.` : ""}
        confirmLabel="Delete paper"
        destructive
        onConfirm={doDelete}
      />
    </div>
  );
}

function AddQPFields({ subjects, subjectsLoading, onClose, onSaved }: {
  subjects: SubjectRow[];
  subjectsLoading: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({ subjectId: "none", year: "", scheme: "", examType: "FINAL", topics: "", link: "" });
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [key]: v }));

  const submit = async () => {
    setSaving(true);
    const ok = await runMutation(
      () => api("question-papers", {
        method: "POST",
        json: {
          subjectId: form.subjectId === "none" ? "" : form.subjectId,
          year: parseInt(form.year, 10) || 0,
          scheme: form.scheme.trim(),
          examType: form.examType,
          topics: form.topics.trim(),
          link: form.link.trim(),
        },
      }),
      "Question paper added"
    );
    setSaving(false);
    if (ok) {
      onClose();
      onSaved();
    }
  };

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Subject *" span>
            <Select value={form.subjectId} onValueChange={set("subjectId")} disabled={subjectsLoading}>
              <SelectTrigger className="w-full bg-background" aria-label="Subject">
                <SelectValue placeholder={subjectsLoading ? "Loading subjects…" : subjects.length === 0 ? "No subjects loaded — pick a department filter first" : "Choose subject"} />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {subjects.map((s) => <SelectItem key={s.id} value={s.id}>{s.code} — {s.name} (Sem {s.semester})</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Year *"><Input id="qp-f-year" inputMode="numeric" value={form.year} onChange={(e) => set("year")(e.target.value)} placeholder="e.g. 2024" /></Field>
          <Field label="Scheme *"><Input id="qp-f-scheme" value={form.scheme} onChange={(e) => set("scheme")(e.target.value)} placeholder="e.g. 2021 scheme" /></Field>
          <Field label="Exam type *">
            <Select value={form.examType} onValueChange={set("examType")}>
              <SelectTrigger className="w-full bg-background" aria-label="Exam type"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="FINAL">Final Exam</SelectItem>
                <SelectItem value="MODEL">Model Paper</SelectItem>
                <SelectItem value="INTERNAL">Internal Exam</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Topics (comma separated) *" span><Input id="qp-f-topics" value={form.topics} onChange={(e) => set("topics")(e.target.value)} placeholder="Trees, Graphs, Sorting" /></Field>
          <Field label="Paper link *" span><Input id="qp-f-link" value={form.link} onChange={(e) => set("link")(e.target.value)} placeholder="https://…" /></Field>
        </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button className="bg-navy hover:bg-navy-dark" onClick={submit} disabled={saving || form.subjectId === "none"}>
          {saving ? <Spinner className="mr-2" /> : null}
          Add paper
        </Button>
      </DialogFooter>
    </>
  );
}

function AddQPDialog({ open, onOpenChange, subjects, subjectsLoading, onSaved }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  subjects: SubjectRow[];
  subjectsLoading: boolean;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto cs-scroll sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-navy">Add question paper</DialogTitle>
          <DialogDescription>The title is generated from the subject, scheme, exam type and year.</DialogDescription>
        </DialogHeader>
        {open ? <AddQPFields subjects={subjects} subjectsLoading={subjectsLoading} onClose={() => onOpenChange(false)} onSaved={onSaved} /> : null}
      </DialogContent>
    </Dialog>
  );
}

/* ============ Tab 9 · Project archive ============ */

const PJ_FILTERS = ["ALL", "PENDING", "APPROVED", "REJECTED"] as const;
type PjFilter = (typeof PJ_FILTERS)[number];

function ProjectsTab() {
  const [status, setStatus] = useState<PjFilter>("ALL");
  const q = useAsyncData<ProjectsData>(() => api<ProjectsData>(`projects?status=${status}`), [status]);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [confirming, setConfirming] = useState<{ id: string; action: "APPROVED" | "REJECTED" | "PENDING"; title: string } | null>(null);

  const doAction = async (id: string, next: "APPROVED" | "REJECTED" | "PENDING") => {
    const ok = await runMutation(
      () => api(`projects/${id}`, { method: "PATCH", json: { status: next } }),
      next === "APPROVED" ? "Project approved" : next === "REJECTED" ? "Project rejected" : "Project moved back to pending"
    );
    if (ok) void q.refetch();
  };

  const items = q.data?.items ?? [];

  return (
    <div className="space-y-5">
      <TabHeading
        title="Project archive"
        sub="Curate the college's student project collection."
        actions={<Button className="bg-navy hover:bg-navy-dark" onClick={() => setAddOpen(true)}><Plus className="mr-2 h-4 w-4" /> Add project</Button>}
      />
      <Chips value={status} onChange={setStatus} ariaLabel="Filter projects by status" options={statusChips(PJ_FILTERS)} />

      {q.loading ? <ListSkeleton rows={4} />
        : q.error ? <ErrorBox message={q.error} onRetry={q.reload} />
        : items.length === 0 ? <EmptyState icon={<FolderOpen className="h-6 w-6" />} title="No projects here" hint={status === "ALL" ? "The archive is empty — add the first project." : `No ${status.toLowerCase()} projects right now.`} />
        : (
          <div className="space-y-3">
            {items.map((p) => (
              <article key={p.id} className="card-hover rounded-xl border border-border/80 bg-card p-4 shadow-soft">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-sm font-bold text-navy">{p.title}</h3>
                      <Badge variant="outline" className="border-bluegrey/30 bg-bluegrey-tint text-[10px] text-bluegrey">{p.department?.code ?? "—"}</Badge>
                      <Badge variant="outline" className="border-border bg-background text-[10px] text-muted-foreground">{p.academicYear}</Badge>
                    </div>
                    <p className="mt-1 line-clamp-2 max-w-3xl text-xs leading-relaxed text-muted-foreground">{p.abstract}</p>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {p.technologies.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 8).map((t) => (
                    <span key={t} className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground">{t}</span>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {p.guide ? <span>Guide: {p.guide.name}</span> : null}
                    {p.teamMembers ? <span className="max-w-[280px] truncate">Team: {p.teamMembers}</span> : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {p.status === "PENDING" ? (
                      <>
                        <Button variant="outline" size="sm" className="border-sage/50 text-sage hover:bg-sage/10 hover:text-sage" onClick={() => setConfirming({ id: p.id, action: "APPROVED", title: p.title })}>
                          <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve
                        </Button>
                        <Button variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirming({ id: p.id, action: "REJECTED", title: p.title })}>
                          Reject
                        </Button>
                      </>
                    ) : p.status === "APPROVED" ? (
                      <Button variant="outline" size="sm" onClick={() => setConfirming({ id: p.id, action: "PENDING", title: p.title })}>Unpublish</Button>
                    ) : (
                      <Button variant="outline" size="sm" className="border-sage/50 text-sage hover:bg-sage/10 hover:text-sage" onClick={() => setConfirming({ id: p.id, action: "APPROVED", title: p.title })}>
                        Approve
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

      <AddProjectDialog open={addOpen} onOpenChange={setAddOpen} onSaved={() => void q.refetch()} />

      <ConfirmDialog
        open={!!confirming}
        onOpenChange={(o) => { if (!o) setConfirming(null); }}
        title={confirming?.action === "APPROVED" ? "Publish this project?" : confirming?.action === "REJECTED" ? "Reject this project?" : "Move back to pending?"}
        description={
          confirming
            ? confirming.action === "APPROVED"
              ? `"${confirming.title}" will be visible in the public project archive.`
              : confirming.action === "REJECTED"
                ? `"${confirming.title}" will be hidden from the archive.`
                : `"${confirming.title}" will be removed from the public archive until reviewed again.`
            : ""
        }
        confirmLabel={confirming?.action === "APPROVED" ? "Approve" : confirming?.action === "REJECTED" ? "Reject" : "Unpublish"}
        destructive={confirming?.action === "REJECTED"}
        onConfirm={async () => { if (confirming) await doAction(confirming.id, confirming.action); }}
      />
    </div>
  );
}

function AddProjectFields({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const deptsQ = useAsyncData<Department[]>(() => api<List<Department>>("departments").then((r) => r.items), []);
  const yearsQ = useAsyncData<string[]>(() => api<ProjectsData>("projects?perPage=6").then((r) => r.years ?? []), []);
  const [form, setForm] = useState({ title: "", abstract: "", departmentId: "none", academicYear: "", technologies: "", teamMembers: "", link: "", status: "APPROVED" });
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [key]: v }));

  const submit = async () => {
    setSaving(true);
    const ok = await runMutation(
      () => api("projects", {
        method: "POST",
        json: {
          title: form.title.trim(),
          abstract: form.abstract.trim(),
          departmentId: form.departmentId === "none" ? "" : form.departmentId,
          academicYear: form.academicYear.trim(),
          technologies: form.technologies.trim(),
          teamMembers: form.teamMembers.trim() || undefined,
          link: form.link.trim() || undefined,
          status: form.status,
        },
      }),
      "Project added to the archive"
    );
    setSaving(false);
    if (ok) {
      onClose();
      onSaved();
    }
  };

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project title *" span><Input id="pj-title" value={form.title} onChange={(e) => set("title")(e.target.value)} placeholder="e.g. Smart library occupancy tracker" /></Field>
          <Field label="Abstract *" span><Textarea id="pj-abstract" rows={3} value={form.abstract} onChange={(e) => set("abstract")(e.target.value)} placeholder="What the project does and how (at least 20 characters)" /></Field>
          <Field label="Department *">
            <Select value={form.departmentId} onValueChange={set("departmentId")} disabled={deptsQ.loading}>
              <SelectTrigger className="w-full bg-background" aria-label="Department"><SelectValue placeholder={deptsQ.loading ? "Loading…" : "Choose department"} /></SelectTrigger>
              <SelectContent className="max-h-60">
                {(deptsQ.data ?? []).map((d) => <SelectItem key={d.id} value={d.id}>{d.code} — {d.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Academic year *">
            {yearsQ.data && yearsQ.data.length > 0 ? (
              <Select value={form.academicYear || "none"} onValueChange={(v) => set("academicYear")(v === "none" ? "" : v)}>
                <SelectTrigger className="w-full bg-background" aria-label="Academic year preset"><SelectValue placeholder="Choose a recent year" /></SelectTrigger>
                <SelectContent className="max-h-60">
                  {yearsQ.data.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : null}
            <Input value={form.academicYear} onChange={(e) => set("academicYear")(e.target.value)} placeholder="or type e.g. 2024-25" className={`${yearsQ.data && yearsQ.data.length > 0 ? "mt-1.5 " : ""}bg-background`} aria-label="Academic year input" />
          </Field>
          <Field label="Technologies *"><Input id="pj-tech" value={form.technologies} onChange={(e) => set("technologies")(e.target.value)} placeholder="Comma separated: React, Node" /></Field>
          <Field label="Team members"><Input id="pj-team" value={form.teamMembers} onChange={(e) => set("teamMembers")(e.target.value)} placeholder="Comma separated (optional)" /></Field>
          <Field label="Publish as">
            <Select value={form.status} onValueChange={set("status")}>
              <SelectTrigger className="w-full bg-background" aria-label="Publish status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="APPROVED">Approved (public)</SelectItem>
                <SelectItem value="PENDING">Pending review</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Report link"><Input id="pj-link" value={form.link} onChange={(e) => set("link")(e.target.value)} placeholder="https://… (optional)" /></Field>
        </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button className="bg-navy hover:bg-navy-dark" onClick={submit} disabled={saving || form.departmentId === "none"}>
          {saving ? <Spinner className="mr-2" /> : null}
          Add project
        </Button>
      </DialogFooter>
    </>
  );
}

function AddProjectDialog({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto cs-scroll sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-navy">Add project</DialogTitle>
          <DialogDescription>You are recorded as the guiding faculty for this entry.</DialogDescription>
        </DialogHeader>
        {open ? <AddProjectFields onClose={() => onOpenChange(false)} onSaved={onSaved} /> : null}
      </DialogContent>
    </Dialog>
  );
}

/* ============ Tab 10 · Reports & analytics ============ */

function AnalyticsTab() {
  const q = useAsyncData<AnalyticsData>(() => api("analytics"), []);

  if (q.loading || q.error || !q.data) {
    return (
      <div className="space-y-5">
        <TabHeading title="Reports & analytics" sub="Borrowing patterns, demand signals and collection health." />
        {q.loading ? <ListSkeleton rows={6} height="h-24" /> : <ErrorBox message={q.error ?? "No analytics data"} onRetry={q.reload} />}
      </div>
    );
  }

  const d = q.data;
  const toBars = (rows: CountedBook[]) =>
    rows
      .filter((r) => r.book)
      .map((r) => ({ label: r.book!.title, sub: r.book!.availableCopies === 0 ? "0 on shelf" : `${r.book!.availableCopies} on shelf`, value: r.count }));

  const copiesStatusTotal = d.copiesByStatus.reduce((acc, c) => acc + c._count.status, 0) || 1;

  return (
    <div className="space-y-5">
      <TabHeading
        title="Reports & analytics"
        sub={`Signals from circulation history · ${d.recentIssuesCount} issues in the last 30 days`}
        actions={<Button variant="outline" size="sm" onClick={q.reload} className="border-gold/50 text-gold-deep hover:bg-gold/10 hover:text-gold-deep"><RefreshCcw className="mr-1.5 h-3.5 w-3.5" /> Refresh</Button>}
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <PanelCard title="Most borrowed" description="All-time circulation leaders">
          <BarList items={toBars(d.mostBorrowed)} barClass="bg-gradient-to-r from-gold-deep to-gold" emptyLabel="No borrowings recorded yet" />
        </PanelCard>
        <PanelCard title="Top reserved" description="Highest hold demand">
          <BarList items={toBars(d.topReserved)} barClass="bg-gradient-to-r from-bluegrey to-[#46617e]" emptyLabel="No reservations recorded yet" />
        </PanelCard>
        <PanelCard title="Unmet demand" description="Reserved often, never on the shelf — consider buying more copies">
          <BarList items={toBars(d.unmetDemand)} barClass="bg-gradient-to-r from-terracotta to-[#8a421f]" emptyLabel="No unmet demand detected" />
        </PanelCard>
        <PanelCard title="Issue trend" description="Books issued per month, last 6 months">
          <TrendBars trend={d.trend} />
        </PanelCard>

        <PanelCard title="Overdue ledger" description="Active loans past their due date">
          {d.overdue.length === 0 ? <BlankNote>Nothing overdue — a clean ledger.</BlankNote> : (
            <ul className="max-h-72 space-y-2.5 overflow-y-auto pr-1 cs-scroll" aria-label="Overdue loans ledger">
              {d.overdue.map((o, i) => {
                const left = Math.abs(daysLeftOf(o.dueDate));
                return (
                  <li key={`${o.user.loginId}-${i}`} className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-background px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-navy">{o.book.title}</p>
                      <p className="truncate text-xs text-muted-foreground">{o.user.name} · {o.user.loginId}</p>
                    </div>
                    <span className="shrink-0 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                      {left} day{left === 1 ? "" : "s"} late
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </PanelCard>

        <PanelCard title="Underused shelf" description="Titles that have never been borrowed">
          {d.underused.length === 0 ? <BlankNote>Every title has circulated at least once.</BlankNote> : (
            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1 cs-scroll" aria-label="Underused titles">
              {d.underused.map((b) => (
                <li key={b.id} className="rounded-lg border border-border/70 bg-background px-3 py-2">
                  <p className="truncate text-sm font-medium text-navy">{b.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{b.author}{b.category ? ` · ${b.category.name}` : ""}</p>
                </li>
              ))}
            </ul>
          )}
        </PanelCard>

        <PanelCard title="Collection gaps" description="Categories with the fewest available copies">
          {d.collectionGaps.length === 0 ? <BlankNote>No category data.</BlankNote> : (
            <div className="space-y-3">
              {d.collectionGaps.map((g) => {
                const ratio = g.books > 0 ? g.available / g.books : 0;
                return (
                  <div key={g.name}>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-xs font-medium text-navy">{g.name}</p>
                      <p className="text-[11px] tabular-nums text-muted-foreground">{g.available} available / {g.books} titles</p>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-muted">
                      <div className={`h-full rounded-full ${ratio < 0.2 ? "bg-terracotta" : ratio < 0.45 ? "bg-gold" : "bg-sage"}`} style={{ width: `${Math.max(6, ratio * 100)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </PanelCard>

        <PanelCard title="Shelf composition" description="Copies by status · resources by type">
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {d.copiesByStatus.map((c) => (
                <span key={c.status} className="inline-flex items-center gap-1.5">
                  <StatusBadge status={c.status} />
                  <span className="text-xs tabular-nums text-muted-foreground">{c._count.status} · {Math.round((c._count.status / copiesStatusTotal) * 100)}%</span>
                </span>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {d.resourcesByType.map((r) => (
                <span key={r.type} className="inline-flex items-center gap-1.5">
                  <ResourceTypeBadge type={r.type} />
                  <span className="text-xs tabular-nums text-muted-foreground">{r._count.type}</span>
                </span>
              ))}
            </div>
          </div>
        </PanelCard>

        <PanelCard title="Popular subjects" description="Issues in the last 6 months by subject">
          {d.popularSubjects.length === 0 ? <BlankNote>No subject activity yet.</BlankNote> : (
            <div className="flex flex-wrap gap-2">
              {d.popularSubjects.map((s) => (
                <span key={s.subject} className="inline-flex items-baseline gap-1.5 rounded-full border border-bluegrey/30 bg-bluegrey-tint px-3 py-1.5 text-xs">
                  <span className="font-semibold text-navy">{s.subject}</span>
                  <span className="tabular-nums text-muted-foreground">{s.count}</span>
                </span>
              ))}
            </div>
          )}
        </PanelCard>
      </div>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <TrendingUp className="h-3.5 w-3.5" /> Historical circulation data
      </p>
    </div>
  );
}

/* ============ Tab 11 · Students ============ */

function StudentDetailDialog({ studentId, onClose }: { studentId: string | null; onClose: () => void }) {
  const q = useAsyncData<StudentDetailData | null>(() => (studentId ? api<StudentDetailData>(`students/${studentId}`) : Promise.resolve(null)), [studentId]);
  const s = q.data?.student;

  return (
    <Dialog open={!!studentId} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto cs-scroll sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-navy">{s ? s.name : "Student record"}</DialogTitle>
          {s ? (
            <DialogDescription>{s.usn ?? s.loginId} · {s.department ? `${s.department.code} — ${s.department.name}` : "No department"} · Semester {s.semester ?? "—"}</DialogDescription>
          ) : (
            <DialogDescription>Loading record…</DialogDescription>
          )}
        </DialogHeader>

        {q.loading ? <ListSkeleton rows={3} />
          : q.error ? <ErrorBox message={q.error} onRetry={q.reload} />
          : s ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-background px-3 py-2.5">
                <Avatar className="h-9 w-9 border">
                  <AvatarFallback className="bg-navy text-[11px] font-semibold text-ivory">{initialsOf(s.name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-navy">{s.email}</p>
                  <p className="text-xs text-muted-foreground">{s.loginId}</p>
                </div>
                {s.active
                  ? <Badge className="border-0 bg-sage/90 text-[10px] text-white">Active</Badge>
                  : <Badge variant="outline" className="border-border bg-muted text-[10px] text-muted-foreground">Deactivated</Badge>}
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Borrowing history</p>
                {(q.data?.borrowings ?? []).length === 0 ? <BlankNote>No borrowings on record.</BlankNote> : (
                  <ul className="max-h-60 space-y-2 overflow-y-auto pr-1 cs-scroll" aria-label="Borrowing history">
                    {q.data!.borrowings.map((b) => (
                      <li key={b.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm text-navy">{b.book.title}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {fmtDate(b.issueDate)} → {b.returnDate ? fmtDate(b.returnDate) : `due ${fmtDate(b.dueDate)}`}
                            {b.copy ? ` · ${b.copy.accessionNumber}` : ""}
                          </p>
                        </div>
                        <StatusBadge status={b.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Reservations</p>
                {(q.data?.reservations ?? []).length === 0 ? <BlankNote>No reservations on record.</BlankNote> : (
                  <ul className="max-h-44 space-y-2 overflow-y-auto pr-1 cs-scroll" aria-label="Reservations">
                    {q.data!.reservations.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm text-navy">{r.book.title}</p>
                          <p className="text-[11px] text-muted-foreground">Requested {fmtDate(r.requestedAt)}</p>
                        </div>
                        <StatusBadge status={r.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
      </DialogContent>
    </Dialog>
  );
}

function StudentsTab({ onChanged }: { onChanged: () => void }) {
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query);
  const [deptId, setDeptId] = useState("all");
  const deptsQ = useAsyncData<Department[]>(() => api<List<Department>>("departments").then((r) => r.items), []);
  const q = useAsyncData<StudentRow[]>(() => {
    const p = new URLSearchParams();
    if (debounced.trim()) p.set("query", debounced.trim());
    if (deptId !== "all") p.set("departmentId", deptId);
    const qs = p.toString();
    return api<List<StudentRow>>(`students${qs ? `?${qs}` : ""}`).then((r) => r.items);
  }, [debounced, deptId]);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<StudentRow | null>(null);

  const setActive = async (s: StudentRow, active: boolean) => {
    const ok = await runMutation(() => api(`students/${s.id}`, { method: "PATCH", json: { active } }), active ? `${s.name} reactivated` : `${s.name} deactivated`);
    if (ok) {
      void q.refetch();
      onChanged();
    }
  };

  const items = q.data ?? [];

  return (
    <div className="space-y-5">
      <TabHeading title="Students" sub="Search the student registry and manage borrowing eligibility." />

      <div className="grid gap-3 rounded-xl border border-border/80 bg-card p-4 shadow-soft sm:grid-cols-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, USN, login ID…" className="h-10 bg-background pl-9" aria-label="Search students" />
        </div>
        <Select value={deptId} onValueChange={setDeptId} disabled={deptsQ.loading}>
          <SelectTrigger className="h-10 w-full bg-background" aria-label="Filter by department"><SelectValue placeholder={deptsQ.loading ? "Loading…" : "All departments"} /></SelectTrigger>
          <SelectContent className="max-h-60">
            <SelectItem value="all">All departments</SelectItem>
            {(deptsQ.data ?? []).map((d) => <SelectItem key={d.id} value={d.id}>{d.code} — {d.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <ListFrame
        loading={q.loading}
        error={q.error}
        onRetry={q.reload}
        isEmpty={items.length === 0}
        empty={<EmptyState icon={<GraduationCap className="h-6 w-6" />} title="No students found" hint={query || deptId !== "all" ? "Try a different search or department filter." : "No students are registered yet."} />}
      >
        <div className="overflow-x-auto cs-scroll">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Student</TableHead>
                <TableHead>USN</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Sem</TableHead>
                <TableHead>Active loans</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <Avatar className="h-8 w-8 border">
                        <AvatarFallback className="bg-navy text-[10px] font-semibold text-ivory">{initialsOf(s.name)}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-navy">{s.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{s.email}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{s.usn ?? "—"}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{s.departmentCode ?? "—"}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{s.semester ?? "—"}</TableCell>
                  <TableCell className="text-sm font-semibold tabular-nums text-navy">{s.activeLoans}</TableCell>
                  <TableCell>
                    {s.active
                      ? <Badge className="border-0 bg-sage/90 text-[10px] text-white">Active</Badge>
                      : <Badge variant="outline" className="border-border bg-muted text-[10px] text-muted-foreground">Deactivated</Badge>}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button variant="outline" size="icon" className="h-8 w-8" aria-label={`View ${s.name}'s record`} title="View record" onClick={() => setDetailId(s.id)}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {s.active ? (
                        <Button variant="outline" size="icon" className="h-8 w-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" aria-label={`Deactivate ${s.name}`} title="Deactivate account" onClick={() => setDeactivateTarget(s)}>
                          <CircleAlert className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Button variant="outline" size="icon" className="h-8 w-8 border-sage/50 text-sage hover:bg-sage/10 hover:text-sage" aria-label={`Reactivate ${s.name}`} title="Reactivate account" onClick={() => setActive(s, true)}>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </ListFrame>

      <StudentDetailDialog studentId={detailId} onClose={() => setDetailId(null)} />

      <ConfirmDialog
        open={!!deactivateTarget}
        onOpenChange={(o) => { if (!o) setDeactivateTarget(null); }}
        title="Deactivate this student?"
        description={deactivateTarget ? `${deactivateTarget.name} (${deactivateTarget.usn || deactivateTarget.loginId}) will not be able to borrow or reserve until reactivated. Existing loans are unaffected.` : ""}
        confirmLabel="Deactivate"
        destructive
        onConfirm={async () => { if (deactivateTarget) await setActive(deactivateTarget, false); }}
      />
    </div>
  );
}

/* ============ Main shell ============ */

export default function LibrarianPortal({ initialTab }: { initialTab?: string }) {
  const { session, navigate, goBack } = useApp();
  const [tab, setTab] = useState<LibTab>(
    initialTab && TAB_IDS.includes(initialTab as LibTab) ? (initialTab as LibTab) : "overview"
  );
  useEffect(() => {
    const resolved: LibTab =
      initialTab && TAB_IDS.includes(initialTab as LibTab) ? (initialTab as LibTab) : "overview";
    setTab(resolved);
  }, [initialTab]);
  const dash = useAsyncData<DashboardData>(() => api("librarian/dashboard"), []);
  const [issueOpen, setIssueOpen] = useState(false);

  const refreshDash = () => void dash.refetch();
  const goTab = (t: LibTab) => {
    setTab(t);
    navigate({ name: "librarian", tab: t === "overview" ? undefined : t });
  };
  const initials = initialsOf(session?.name ?? "L");

  return (
    <div className="flex min-h-[calc(100vh-8rem)] flex-col md:flex-row">
      {/* ---------------- Sidebar (fixed below the global nav, desktop) ---------------- */}
      <aside className="hidden w-60 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:sticky md:top-[4.25rem] md:flex md:h-[calc(100vh-4.25rem)] md:overflow-hidden md:border-r-0">
        <div className="flex h-full flex-col p-4">
          <div className="px-2 pt-1">
            <Logo variant="light" size="sm" />
            <p className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-gold-soft">Staff Portal</p>
          </div>

          <div className="mt-5 flex items-center gap-3 rounded-xl bg-ivory/5 p-3">
            <Avatar className="h-10 w-10 border border-ivory/20">
              <AvatarFallback className="bg-gold/20 text-xs font-bold text-gold-soft">{initials}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ivory">{session?.name ?? "Librarian"}</p>
              <p className="truncate text-xs text-ivory/60">{session?.loginId}</p>
              <Badge variant="outline" className="mt-1 border-gold/50 bg-gold/10 px-1.5 py-0 text-[9px] uppercase tracking-wider text-gold-soft">
                {session?.role ?? "LIBRARIAN"}
              </Badge>
            </div>
          </div>

          <nav className="mt-5 flex flex-1 flex-col gap-1 overflow-y-auto cs-scroll-dark" aria-label="Librarian portal sections">
            {TAB_ITEMS.map((t) => {
              const pending = t.pendingKey && dash.data ? dash.data.stats[t.pendingKey] : 0;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => goTab(t.id)}
                  aria-current={tab === t.id ? "page" : undefined}
                  className={`relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                    tab === t.id ? "bg-ivory/10 text-ivory" : "text-ivory/65 hover:bg-ivory/10 hover:text-ivory"
                  }`}
                >
                  {tab === t.id ? <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-full bg-gold" aria-hidden="true" /> : null}
                  {t.icon}
                  <span className="truncate">{t.label}</span>
                  {pending > 0 ? <span className="ml-auto rounded-full bg-gold px-1.5 py-0.5 text-[10px] font-bold text-navy-dark">{pending}</span> : null}
                </button>
              );
            })}
          </nav>

          <p className="mt-3 px-2 text-[10px] leading-relaxed text-ivory/40">CampusShelf Librarian Portal</p>
        </div>
      </aside>

      {/* ---------------- Content ---------------- */}
      <div className="min-w-0 flex-1 bg-ivory p-4 sm:p-6 lg:p-8">
        {/* consistent Back control — above the section heading, sidebar untouched */}
        <BackButton onClick={() => goBack({ name: "landing" })} className="mb-3" />

        {/* mobile chips */}
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1 cs-scroll md:hidden" role="tablist" aria-label="Librarian sections">
          {TAB_ITEMS.map((t) => {
            const pending = t.pendingKey && dash.data ? dash.data.stats[t.pendingKey] : 0;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => goTab(t.id)}
                className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-medium transition ${
                  tab === t.id ? "border-navy bg-navy text-ivory" : "border-border bg-card text-muted-foreground"
                }`}
              >
                {t.icon}
                {t.label}
                {pending > 0 ? (
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${tab === t.id ? "bg-gold text-navy-dark" : "bg-gold/20 text-gold-deep"}`}>
                    {pending}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {dash.loading && !dash.data ? (
          <PageLoader label="Preparing your console…" />
        ) : dash.error ? (
          <div className="mx-auto max-w-2xl"><ErrorBox message={dash.error} onRetry={dash.reload} /></div>
        ) : dash.data ? (
          <div className="mx-auto max-w-6xl fade-in-up" key={tab}>
            {tab === "overview" && <OverviewTab data={dash.data} goTab={goTab} onOpenIssue={() => setIssueOpen(true)} />}
            {tab === "circulation" && <CirculationTab settings={dash.data.settings} onChanged={refreshDash} />}
            {tab === "reservations" && <ReservationsTab onChanged={refreshDash} />}
            {tab === "exchanges" && <ExchangesTab onChanged={refreshDash} />}
            {tab === "purchases" && <PurchasesTab onChanged={refreshDash} />}
            {tab === "books" && <BooksTab onChanged={refreshDash} />}
            {tab === "resources" && <ResourcesTab onChanged={refreshDash} />}
            {tab === "qpapers" && <QPapersTab />}
            {tab === "projects" && <ProjectsTab />}
            {tab === "analytics" && <AnalyticsTab />}
            {tab === "students" && <StudentsTab onChanged={refreshDash} />}
          </div>
        ) : null}
      </div>

      <IssueDialog open={issueOpen} onOpenChange={setIssueOpen} settings={dash.data?.settings ?? FALLBACK_SETTINGS} onIssued={refreshDash} />
    </div>
  );
}

/* Neutral defaults so the quick-action dialog renders before the dashboard resolves. */
const FALLBACK_SETTINGS: LibSettings = {
  borrowLimit: 4,
  loanDays: 14,
  maxRenewals: 2,
  reservationLimit: 3,
  reservationHoldDays: 2,
  finePerDay: 2,
  exchangeEnabled: true,
};
