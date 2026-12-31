"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowLeftRight, ArrowRight, BookMarked, BookOpen, BookUp2, Bookmark,
  ExternalLink, FileText, FlaskConical, GraduationCap, Handshake, Hash, Heart, History,
  LayoutDashboard, Plus, RefreshCcw, ScrollText, Search, X,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  AvailabilityBadge, BackButton, BookCover, BookmarkButton, ConfirmDialog, DateLine, DueTone, EmptyState,
  ErrorBox, PageLoader, ResourceTypeBadge, Spinner, StatusBadge, api, dueLabel, fmtDate,
  fmtDateTime, runMutation, useAsyncData, type BookSummary,
} from "../ui";
import { useApp, type SessionUser, type View } from "../context";

/* ============ Types ============ */

type Borrowing = {
  id: string;
  issueDate: string;
  dueDate: string;
  returnDate?: string | null;
  status: string;
  renewals: number;
  daysLeft?: number;
  overdue?: boolean;
  estimatedFine?: number;
  book: { id: string; title: string; author: string; isbn?: string; shelfLocation?: string | null; category?: { name: string } | null };
  copy?: { accessionNumber: string } | null;
};

type Reservation = {
  id: string;
  status: string;
  note?: string | null;
  requestedAt: string;
  decidedAt?: string | null;
  book: { id: string; title: string; author: string; shelfLocation?: string | null };
  decidedBy?: { name: string } | null;
  queuePosition?: number | null;
};

type SavedItem = { id: string; createdAt: string; book: BookSummary };

type PurchaseRequest = {
  id: string;
  title: string;
  author: string;
  isbn?: string | null;
  subject: string;
  reason: string;
  status: string;
  adminNote?: string | null;
  createdAt: string;
  decidedBy?: { name: string } | null;
};

/* Slim exchange shape returned by student/dashboard (titles only) */
type PendingExchange = {
  id: string;
  status: string;
  createdAt: string;
  offeredBook: { title: string };
  requestedBook?: { title: string } | null;
};

/* Full exchange shape returned by GET exchanges */
type Exchange = {
  id: string;
  note?: string | null;
  status: string;
  createdAt: string;
  decidedAt?: string | null;
  offeredBook: { id: string; title: string; author: string };
  requestedBook?: { id: string; title: string; author: string } | null;
  decidedBy?: { name: string } | null;
};

type LibSettings = {
  borrowLimit: number;
  loanDays: number;
  maxRenewals: number;
  reservationLimit: number;
  reservationHoldDays: number;
  finePerDay: number;
  exchangeEnabled: boolean;
  holidayBorrowLimit?: number | null;
  holidayReturnRule?: string | null;
  maxFine?: number | null;
  openingHours?: string | null;
  holidayNotices?: string | null;
  updatedAt?: string;
};

type RecommendedResource = {
  id: string;
  title: string;
  type: string;
  subject?: { code: string; name: string } | null;
  link: string;
  isSample?: boolean;
};

type RecentlyViewedItem = {
  id: string;
  itemType: "BOOK" | "RESOURCE" | "PAPER";
  itemId: string;
  title: string;
  viewedAt: string;
};

type DashboardData = {
  borrowed: Borrowing[];
  stats: {
    activeLoans: number; returnedCount: number; activeReservations: number; pendingRequests: number;
    savedCount: number; unreadNotifications: number; overdueCount: number; upcomingDue: number;
  };
  reservations?: (Reservation & { book: { id: string; title: string; author: string } })[];
  pendingPurchases?: PurchaseRequest[];
  pendingExchanges?: PendingExchange[];
  recommended: RecommendedResource[];
  recentlyViewed?: RecentlyViewedItem[];
  settings: LibSettings;
};

type List<T> = { items: T[] };

type StudentTab = "overview" | "guide" | "borrowed" | "history" | "reservations" | "wishlist" | "requests" | "exchange";

const TAB_IDS: StudentTab[] = ["overview", "guide", "borrowed", "history", "reservations", "wishlist", "requests", "exchange"];

const TAB_ITEMS: { id: StudentTab; label: string; icon: ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: "guide", label: "Library Guide", icon: <BookOpen className="h-4 w-4" /> },
  { id: "borrowed", label: "My Borrowed Books", icon: <BookUp2 className="h-4 w-4" /> },
  { id: "history", label: "Borrowing History", icon: <History className="h-4 w-4" /> },
  { id: "reservations", label: "Reservations", icon: <Bookmark className="h-4 w-4" /> },
  { id: "wishlist", label: "Wishlist", icon: <Heart className="h-4 w-4" /> },
  { id: "requests", label: "Purchase Suggestions", icon: <FileText className="h-4 w-4" /> },
  { id: "exchange", label: "Book Exchange", icon: <ArrowLeftRight className="h-4 w-4" /> },
];

/* ============ Main shell ============ */

export default function StudentDashboard({ initialTab }: { initialTab?: string }) {
  const { session, navigate, goBack, unread } = useApp();
  const [tab, setTab] = useState<StudentTab>(
    initialTab && TAB_IDS.includes(initialTab as StudentTab) ? (initialTab as StudentTab) : "overview"
  );
  useEffect(() => {
    const resolved: StudentTab =
      initialTab && TAB_IDS.includes(initialTab as StudentTab) ? (initialTab as StudentTab) : "overview";
    setTab(resolved);
  }, [initialTab]);
  const selectTab = (next: StudentTab) => {
    setTab(next);
    navigate({ name: "student", tab: next === "overview" ? undefined : next });
  };

  const dash = useAsyncData<DashboardData>(() => api("student/dashboard"), []);

  const needLoans = tab === "borrowed" || tab === "requests" || tab === "exchange";
  const borrowedQ = useAsyncData<Borrowing[] | null>(
    () => (needLoans ? api<List<Borrowing>>("borrowings?status=ACTIVE").then((r) => r.items) : Promise.resolve(null)),
    [needLoans]
  );
  const historyQ = useAsyncData<Borrowing[] | null>(
    () => (tab === "history" ? api<List<Borrowing>>("borrowings?status=RETURNED").then((r) => r.items) : Promise.resolve(null)),
    [tab === "history"]
  );
  const reservationsQ = useAsyncData<Reservation[] | null>(
    () => (tab === "reservations" ? api<List<Reservation>>("reservations").then((r) => r.items) : Promise.resolve(null)),
    [tab === "reservations"]
  );
  const wishlistQ = useAsyncData<SavedItem[] | null>(
    () => (tab === "wishlist" ? api<List<SavedItem>>("saved-books").then((r) => r.items) : Promise.resolve(null)),
    [tab === "wishlist"]
  );
  const purchasesQ = useAsyncData<PurchaseRequest[] | null>(
    () => (tab === "requests" ? api<List<PurchaseRequest>>("purchase-requests").then((r) => r.items) : Promise.resolve(null)),
    [tab === "requests"]
  );
  const exchangesQ = useAsyncData<Exchange[] | null>(
    () => (tab === "requests" || tab === "exchange" ? api<List<Exchange>>("exchanges").then((r) => r.items) : Promise.resolve(null)),
    [tab === "requests" || tab === "exchange"]
  );

  const [renewingId, setRenewingId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Reservation | null>(null);

  const handleRenew = async (id: string) => {
    setRenewingId(id);
    const ok = await runMutation(() => api(`borrowings/${id}/renew`, { method: "POST" }), "Loan renewed successfully");
    if (ok) {
      void dash.refetch();
      void borrowedQ.refetch();
    }
    setRenewingId(null);
  };

  /* remove one entry from the recently-viewed feed — only the feed entry is
     deleted; the book/resource/paper record itself is untouched */
  const handleRemoveRecent = async (id: string) => {
    const ok = await runMutation(
      () => api(`recently-viewed/${id}`, { method: "DELETE" }),
      "Removed from recently viewed",
    );
    if (ok) {
      dash.setData((d) =>
        d ? { ...d, recentlyViewed: (d.recentlyViewed ?? []).filter((x) => x.id !== id) } : d,
      );
    }
  };

  const unsaveBook = async (bookId: string) => {
    const ok = await runMutation(() => api("saved-books", { method: "POST", json: { bookId } }), "Removed from wishlist");
    if (ok) {
      void wishlistQ.refetch();
      void dash.refetch();
    }
  };

  const doCancelReservation = async () => {
    if (!cancelTarget) return;
    const target = cancelTarget;
    const ok = await runMutation(
      () => api(`reservations/${target.id}`, { method: "PATCH", json: { action: "cancel" } }),
      "Reservation cancelled"
    );
    if (ok) {
      void reservationsQ.refetch();
      void dash.refetch();
    }
  };

  const initials = (session?.name ?? "S")
    .split(" ")
    .map((p) => p.charAt(0))
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const firstName = (session?.name ?? "reader").split(" ")[0];

  return (
    <div className="flex min-h-[calc(100vh-8rem)] flex-col bg-mist md:flex-row">
      {/* ---------------- Sidebar (fixed below the global nav, desktop) ---------------- */}
      <aside className="teal-nav hidden w-64 shrink-0 flex-col overflow-hidden border-r-0 md:sticky md:top-[4.25rem] md:flex md:h-[calc(100vh-4.25rem)]">
        <div className="flex h-full flex-col p-4">
          <div className="px-2 pt-1">
            <span className="font-display text-lg font-bold tracking-tight text-mist">CampusShelf</span>
            <p className="mt-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-coral">
              <span className="h-[1.5px] w-3.5 bg-coral/70" aria-hidden="true" /> Student Portal
            </p>
          </div>

          <div className="glass-teal mt-5 rounded-xl p-3">
            <div className="flex items-center gap-3">
              <Avatar className="h-10 w-10 border border-teal-action/40 ring-2 ring-teal-action/20">
                <AvatarFallback className="bg-teal-action/30 text-xs font-bold text-mist">{initials}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-mist">{session?.name ?? "Student"}</p>
                <p className="truncate text-xs text-mist/70">{session?.usn ?? session?.loginId}</p>
                <p className="truncate text-[11px] text-mist/50">
                  {session?.departmentCode ?? "—"} · Sem {session?.semester ?? "—"}
                </p>
              </div>
            </div>
          </div>

          <nav className="cs-scroll-dark mt-5 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto" aria-label="Student portal sections">
            {TAB_ITEMS.map((t) => (
              <button
                key={t.id}
                type="button"
                data-tab={t.id}
                onClick={() => selectTab(t.id)}
                aria-current={tab === t.id ? "page" : undefined}
                className={`relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  tab === t.id
                    ? "bg-mist/10 text-mist shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                    : "text-mist/60 hover:bg-mist/5 hover:text-mist"
                }`}
              >
                {tab === t.id ? (
                  <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-coral" aria-hidden="true" />
                ) : null}
                {t.icon}
                {t.label}
              </button>
            ))}
          </nav>
          <p className="px-2 pb-1 text-[10px] text-mist/40">CampusShelf Student Portal · Verified VTU records</p>
        </div>
      </aside>

      {/* ---------------- Content ---------------- */}
      <div className="min-w-0 flex-1 bg-mist">
        {/* consistent Back control — above the section heading, sidebar untouched */}
        <div className="px-4 pt-4 sm:px-6 lg:px-8">
          <BackButton onClick={() => goBack({ name: "landing" })} />
        </div>

        {/* welcome header band */}
        <header className="aqua-band border-b border-teal-deep/10 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-2xl font-bold text-ink sm:text-3xl">Hello, {firstName}</h1>
              {unread > 0 ? (
                <button
                  type="button"
                  onClick={() => navigate({ name: "notifications" })}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-coral/50 bg-coral-tint px-3 py-1.5 text-xs font-semibold text-coral-deep transition hover:bg-coral/15"
                  aria-label={`${unread} unread notifications — open notifications`}
                >
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-coral" aria-hidden="true" />
                  {unread} unread alert{unread === 1 ? "" : "s"}
                </button>
              ) : null}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {session?.usn ? (
                <span className="shadow-teal-soft inline-flex items-center gap-1.5 rounded-full border border-teal-deep/15 bg-panel px-3 py-1 text-xs font-medium text-ink">
                  <Hash className="h-3.5 w-3.5 text-teal-action" /> USN {session.usn}
                </span>
              ) : null}
              {session?.departmentName ? (
                <span className="shadow-teal-soft inline-flex items-center gap-1.5 rounded-full border border-teal-deep/15 bg-panel px-3 py-1 text-xs font-medium text-ink">
                  <GraduationCap className="h-3.5 w-3.5 text-teal-action" /> {session.departmentName}
                </span>
              ) : null}
              {session?.semester ? (
                <span className="shadow-teal-soft inline-flex items-center gap-1.5 rounded-full border border-teal-deep/15 bg-panel px-3 py-1 text-xs font-medium text-ink">
                  <BookOpen className="h-3.5 w-3.5 text-teal-action" /> Semester {session.semester}
                </span>
              ) : null}
            </div>
          </div>
        </header>

        {/* mobile chips */}
        <div className="flex gap-2 overflow-x-auto px-4 pb-1 pt-4 cs-scroll-teal sm:px-6 md:hidden lg:px-8" role="tablist" aria-label="Student sections">
          {TAB_ITEMS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              data-tab={t.id}
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-medium transition ${
                tab === t.id
                  ? "border-teal-action bg-teal-action text-white"
                  : "border-teal-deep/15 bg-panel text-ink-soft hover:text-ink"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        <main className="p-4 sm:p-6 lg:p-8">
          {dash.loading && !dash.data ? (
            <PageLoader label="Loading your dashboard…" />
          ) : dash.error ? (
            <ErrorBox message={dash.error} onRetry={dash.reload} />
          ) : dash.data ? (
            <div className="mx-auto max-w-6xl">
              {tab === "overview" && (
                <OverviewTab
                  data={dash.data}
                  session={session}
                  navigate={navigate}
                  goTab={selectTab}
                />
              )}
              {tab === "guide" && (
                <LibraryGuideTab settings={dash.data.settings} goTab={selectTab} navigate={navigate} />
              )}
              {tab === "borrowed" && (
                <BorrowedTab
                  loans={borrowedQ.data}
                  loading={borrowedQ.loading}
                  error={borrowedQ.error}
                  reload={borrowedQ.reload}
                  settings={dash.data.settings}
                  renewingId={renewingId}
                  onRenew={handleRenew}
                  navigate={navigate}
                />
              )}
              {tab === "history" && (
                <HistoryTab
                  items={historyQ.data}
                  loading={historyQ.loading}
                  error={historyQ.error}
                  reload={historyQ.reload}
                  navigate={navigate}
                />
              )}
              {tab === "reservations" && (
                <ReservationsTab
                  items={reservationsQ.data}
                  loading={reservationsQ.loading}
                  error={reservationsQ.error}
                  reload={reservationsQ.reload}
                  reservationLimit={dash.data.settings.reservationLimit}
                  onCancel={(r) => setCancelTarget(r)}
                  navigate={navigate}
                />
              )}
              {tab === "wishlist" && (
                <WishlistTab
                  items={wishlistQ.data}
                  loading={wishlistQ.loading}
                  error={wishlistQ.error}
                  reload={wishlistQ.reload}
                  onUnsave={unsaveBook}
                  navigate={navigate}
                />
              )}
              {tab === "requests" && (
                <RequestsTab
                  purchases={purchasesQ.data}
                  purchasesLoading={purchasesQ.loading}
                  purchasesError={purchasesQ.error}
                  reloadPurchases={purchasesQ.reload}
                  onDashRefetch={() => void dash.refetch()}
                />
              )}
              {tab === "exchange" && (
                <ExchangeTab
                  exchanges={exchangesQ.data}
                  loading={exchangesQ.loading}
                  error={exchangesQ.error}
                  reload={exchangesQ.reload}
                  loans={borrowedQ.data ?? []}
                  loansLoading={borrowedQ.loading}
                  onDashRefetch={() => void dash.refetch()}
                />
              )}
            </div>
          ) : null}
        </main>
      </div>

      <ConfirmDialog
        open={!!cancelTarget}
        onOpenChange={(o) => {
          if (!o) setCancelTarget(null);
        }}
        title="Cancel this reservation?"
        description={cancelTarget ? `The hold on "${cancelTarget.book.title}" will be released. This cannot be undone.` : ""}
        confirmLabel="Cancel reservation"
        destructive
        onConfirm={doCancelReservation}
      />
    </div>
  );
}

/* ============ Shared bits ============ */

function TabHeading({ kicker, title, sub }: { kicker: string; title: string; sub?: string }) {
  return (
    <div className="mb-5 border-b border-teal-deep/10 pb-4">
      <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-coral-deep">
        <span className="ornament-coral" aria-hidden="true" />
        {kicker}
      </p>
      <h2 className="font-display mt-1.5 text-xl font-bold text-ink sm:text-2xl">{title}</h2>
      {sub ? <p className="mt-1 text-sm text-ink-soft">{sub}</p> : null}
    </div>
  );
}

function Panel({
  label,
  head,
  children,
}: {
  label: string;
  head?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} className="rounded-xl border border-teal-deep/10 bg-panel shadow-teal-soft">
      {head}
      {children}
    </section>
  );
}

function PanelHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-deep/10 p-4 sm:px-5">
      <div className="min-w-0">
        <h3 className="font-display font-bold text-ink">{title}</h3>
        {sub ? <p className="text-xs text-ink-soft">{sub}</p> : null}
      </div>
      {right ?? null}
    </div>
  );
}

function ListSkeleton({ rows = 4, height = "h-16" }: { rows?: number; height?: string }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className={`${height} w-full rounded-xl bg-teal-tint/70`} />
      ))}
    </div>
  );
}

function StatTile({
  icon,
  label,
  value,
  hint,
  tone = "teal",
}: {
  icon: ReactNode;
  label: string;
  value: number;
  hint: string;
  tone?: "teal" | "coral";
}) {
  const chip = tone === "coral" ? "bg-coral-tint text-coral-deep" : "bg-teal-action/10 text-teal-action";
  return (
    <div className="card-teal rounded-xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">{label}</p>
          <p className="font-display mt-1.5 text-[1.7rem] font-bold leading-none text-ink tabular-nums">{value}</p>
          <p className="mt-1.5 truncate text-[11px] text-ink-soft">{hint}</p>
        </div>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${chip}`} aria-hidden="true">
          {icon}
        </span>
      </div>
    </div>
  );
}

/* chip styles reused across the dashboard */
const chipTeal = "inline-flex items-center gap-1 rounded-full border border-teal-action/40 bg-teal-tint px-2 py-0.5 text-[10.5px] font-medium text-teal-action";
const chipCoral = "inline-flex items-center gap-1 rounded-full border border-coral/50 bg-coral-tint px-2 py-0.5 text-[10.5px] font-semibold text-coral-deep";
const chipNeutral = "inline-flex items-center gap-1 rounded-full border border-teal-deep/15 bg-aqua px-2 py-0.5 text-[10.5px] font-medium text-ink-soft";

function isLoanOverdue(b: Borrowing): boolean {
  return !!b.overdue || (b.daysLeft ?? 0) < 0;
}

/** Honest renewal eligibility chip: overdue blocks, renewal limit blocks. */
function RenewalChip({ loan, settings }: { loan: Borrowing; settings: LibSettings }) {
  if (isLoanOverdue(loan)) {
    return (
      <span className={chipCoral} title="Overdue loans cannot be renewed — return the book at the desk">
        Overdue — renewal blocked
      </span>
    );
  }
  if (loan.renewals >= settings.maxRenewals) {
    return <span className={chipNeutral}>Renewal limit reached</span>;
  }
  return <span className={chipTeal}>Renewal available</span>;
}

/** Coral overdue badge, DueTone for due-in days. */
function DueStatus({ loan }: { loan: Borrowing }) {
  if (isLoanOverdue(loan)) {
    return (
      <span className={chipCoral}>
        <AlertTriangle className="h-3 w-3" />
        Overdue
      </span>
    );
  }
  const dl = dueLabel(loan.dueDate, loan.daysLeft ?? 0);
  return <DueTone text={dl.text} tone={dl.tone} />;
}

function RenewControl({
  loan,
  settings,
  renewingId,
  onRenew,
}: {
  loan: Borrowing;
  settings: LibSettings;
  renewingId: string | null;
  onRenew: (id: string) => void | Promise<void>;
}) {
  const allowed = !isLoanOverdue(loan) && loan.renewals < settings.maxRenewals;
  return (
    <div className="flex flex-col items-end gap-1.5">
      <RenewalChip loan={loan} settings={settings} />
      {allowed ? (
        <Button
          type="button"
          size="sm"
          disabled={renewingId === loan.id}
          className="bg-teal-action text-white hover:bg-teal-action-dark"
          onClick={() => onRenew(loan.id)}
          aria-label={`Renew ${loan.book.title}`}
        >
          {renewingId === loan.id ? (
            <Spinner className="mr-1.5" />
          ) : (
            <RefreshCcw className="mr-1.5 h-3.5 w-3.5" />
          )}
          Renew
        </Button>
      ) : null}
    </div>
  );
}

function SampleBadge() {
  return (
    <Badge variant="outline" className="border-coral/40 gap-1 bg-coral-tint text-[10px] text-coral-deep">
      <FlaskConical className="h-3 w-3" /> No online copy
    </Badge>
  );
}

function openResource(r: RecommendedResource) {
  if (r.isSample || !r.link) return;
  void api(`resources/${r.id}/view`, { method: "POST" }).catch(() => undefined);
  window.open(r.link, "_blank", "noopener,noreferrer");
}

/* ---- recently viewed helpers (shared by the two overview panels) ---- */

function RecentTypeIcon({ itemType }: { itemType: RecentlyViewedItem["itemType"] }) {
  if (itemType === "BOOK") return <BookMarked className="h-4 w-4" />;
  if (itemType === "RESOURCE") return <FileText className="h-4 w-4" />;
  return <ScrollText className="h-4 w-4" />;
}

function recentTypeLabel(itemType: RecentlyViewedItem["itemType"]): string {
  if (itemType === "BOOK") return "Book";
  if (itemType === "RESOURCE") return "Digital resource";
  return "Question paper";
}

/* ============ Overview ============ */

function OverviewTab({
  data,
  session,
  navigate,
  goTab,
}: {
  data: DashboardData;
  session: SessionUser | null;
  navigate: (v: View) => void;
  goTab: (t: StudentTab) => void;
}) {
  const { stats, settings, borrowed } = data;
  const sortedLoans = [...borrowed].sort(
    (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
  );
  const nextLoan = sortedLoans[0] ?? null;
  const nextOverdue = nextLoan ? isLoanOverdue(nextLoan) : false;
  const nextDueSoon = nextLoan ? !nextOverdue && (nextLoan.daysLeft ?? 99) <= 3 : false;
  const pendingTotal = stats.activeReservations + stats.pendingRequests;

  return (
    <div className="space-y-6">
      {/* 1. Welcome section */}
      <section className="rounded-2xl border border-teal-deep/10 bg-panel p-5 shadow-teal-soft sm:p-6">
        <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-coral-deep">
          <span className="ornament-coral" aria-hidden="true" /> Welcome
        </p>
        <h2 className="mt-1.5 font-display text-2xl font-bold text-ink">
          Welcome back, {session?.name ?? "Student"}
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          {session?.departmentName ? `${session.departmentName}` : "CampusShelf Member"}
          {session?.semester ? ` · Semester ${session.semester}` : ""}
          {" — "}Here is a quick snapshot of your library status.
        </p>
      </section>

      {/* 2. Only three important status cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => goTab("borrowed")}
          className="rounded-2xl border border-teal-deep/10 bg-panel p-5 text-left shadow-teal-soft transition hover:border-teal-action/40 hover:shadow-teal-lift"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Books Borrowed</span>
            <BookUp2 className="h-5 w-5 text-teal-action" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold text-ink">
            {stats.activeLoans} <span className="text-lg font-medium text-ink-soft">/ {settings.borrowLimit}</span>
          </p>
          <p className="mt-1 text-xs text-ink-soft">Active loans out of borrowing limit</p>
        </button>

        <button
          type="button"
          onClick={() => goTab("borrowed")}
          className="rounded-2xl border border-teal-deep/10 bg-panel p-5 text-left shadow-teal-soft transition hover:border-teal-action/40 hover:shadow-teal-lift"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Due Soon</span>
            <AlertTriangle className={`h-5 w-5 ${stats.overdueCount > 0 || stats.upcomingDue > 0 ? "text-coral-deep" : "text-teal-action"}`} />
          </div>
          <p className="mt-3 font-display text-3xl font-bold text-ink">{stats.upcomingDue}</p>
          <p className="mt-1 text-xs text-ink-soft">
            {stats.overdueCount > 0
              ? `${stats.overdueCount} overdue · ₹${settings.finePerDay}/day fine`
              : "Books approaching their due date"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => goTab("reservations")}
          className="rounded-2xl border border-teal-deep/10 bg-panel p-5 text-left shadow-teal-soft transition hover:border-teal-action/40 hover:shadow-teal-lift"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Pending Requests</span>
            <Bookmark className="h-5 w-5 text-teal-action" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold text-ink">{pendingTotal}</p>
          <p className="mt-1 text-xs text-ink-soft">
            {stats.activeReservations} reservation{stats.activeReservations === 1 ? "" : "s"} · {stats.pendingRequests} suggestion/exchange
          </p>
        </button>
      </div>

      {/* 3. Next Due Date */}
      <section className="rounded-2xl border border-teal-deep/10 bg-panel p-5 shadow-teal-soft sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-ink">Next Due Date</h3>
          {nextLoan ? (
            <Button
              variant="outline"
              size="sm"
              className="border-teal-action/40 text-teal-action hover:bg-teal-tint"
              onClick={() => goTab("borrowed")}
            >
              Manage loans <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>

        {!nextLoan ? (
          <p className="mt-3 text-sm text-ink-soft">
            You have no books currently checked out. Visit Explore Books to borrow your next read.
          </p>
        ) : (
          <div className="mt-4 flex flex-col gap-4 rounded-xl border border-teal-deep/10 bg-mist/60 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <BookCover book={nextLoan.book} className="aspect-[3/4] w-11 shrink-0" />
              <div className="min-w-0">
                <p className="truncate font-display text-base font-bold text-ink">{nextLoan.book.title}</p>
                <p className="truncate text-xs text-ink-soft">{nextLoan.book.author}</p>
                <p className="mt-1 text-xs font-medium text-ink">
                  Return by: <span className="font-semibold">{fmtDate(nextLoan.dueDate)}</span>
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {nextOverdue ? (
                <Badge className="bg-coral-deep text-white">
                  Overdue · ₹{settings.finePerDay}/day
                </Badge>
              ) : nextDueSoon ? (
                <Badge variant="outline" className="border-coral/50 bg-coral-tint text-coral-deep">
                  Due soon ({nextLoan.daysLeft} day{nextLoan.daysLeft === 1 ? "" : "s"} left)
                </Badge>
              ) : null}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

/* ============ Borrowed ============ */

function BorrowedTab({
  loans,
  loading,
  error,
  reload,
  settings,
  renewingId,
  onRenew,
  navigate,
}: {
  loans: Borrowing[] | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  settings: LibSettings;
  renewingId: string | null;
  onRenew: (id: string) => void | Promise<void>;
  navigate: (v: View) => void;
}) {
  return (
    <div>
      <TabHeading
        kicker="Loans"
        title="My Borrowed Books"
        sub={`Library rules: ${settings.loanDays} day loans, ${settings.maxRenewals} renewals, ₹${settings.finePerDay}/day fine (demo policy)`}
      />

      {error ? <ErrorBox message={error} onRetry={reload} /> : null}

      {loading && !loans ? (
        <ListSkeleton rows={4} />
      ) : !error && loans && loans.length === 0 ? (
        <EmptyState
          icon={<BookUp2 className="h-6 w-6" />}
          title="No active loans"
          hint="Books you borrow will appear here with due dates and renewal options."
          action={
            <Button className="bg-teal-action text-white hover:bg-teal-action-dark" onClick={() => navigate({ name: "explore" })}>
              <Search className="mr-2 h-4 w-4" /> Browse catalogue
            </Button>
          }
        />
      ) : !error && loans ? (
        <div className="rounded-xl border border-teal-deep/10 bg-panel shadow-teal-soft">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-teal-deep/10 hover:bg-transparent">
                  <TableHead className="text-ink-soft">Book</TableHead>
                  <TableHead className="text-ink-soft">Copy</TableHead>
                  <TableHead className="text-ink-soft">Issued</TableHead>
                  <TableHead className="text-ink-soft">Due</TableHead>
                  <TableHead className="text-ink-soft">Renewals</TableHead>
                  <TableHead className="text-ink-soft">Renewal</TableHead>
                  <TableHead className="text-right text-ink-soft">Action</TableHead>
                  <TableHead className="text-ink-soft">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loans.map((b) => (
                  <TableRow key={b.id} className="border-teal-deep/10">
                    <TableCell className="max-w-[240px]">
                      <p className="truncate font-medium text-ink">{b.book.title}</p>
                      <p className="truncate text-xs text-ink-soft">{b.book.author}</p>
                      {b.book.shelfLocation ? (
                        <p className="mt-0.5 truncate text-[11px] text-ink-soft">Shelf {b.book.shelfLocation}</p>
                      ) : null}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-ink">{b.copy?.accessionNumber ?? "—"}</TableCell>
                    <TableCell className="text-sm text-ink">{fmtDate(b.issueDate)}</TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1.5">
                        <span className="text-sm text-ink">{fmtDate(b.dueDate)}</span>
                        <DueStatus loan={b} />
                        {isLoanOverdue(b) && b.estimatedFine && b.estimatedFine > 0 ? (
                          <span className="text-[11px] font-medium text-coral-deep">Est. fine ₹{b.estimatedFine}</span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-ink">
                      {b.renewals} / {settings.maxRenewals}
                    </TableCell>
                    <TableCell>
                      <RenewalChip loan={b} settings={settings} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isLoanOverdue(b) || b.renewals >= settings.maxRenewals || renewingId === b.id}
                        className="border-teal-action/40 text-teal-action hover:bg-teal-tint hover:text-teal-action-dark"
                        onClick={() => onRenew(b.id)}
                        aria-label={`Renew ${b.book.title}`}
                      >
                        {renewingId === b.id ? (
                          <Spinner className="mr-1.5" />
                        ) : (
                          <RefreshCcw className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Renew
                      </Button>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={b.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="border-t border-teal-deep/10 px-4 py-2.5 text-[11px] text-ink-soft sm:px-5">
            Renewals are blocked while a loan is overdue or once the renewal limit is reached — the library desk confirms the final decision.
          </p>
        </div>
      ) : null}
    </div>
  );
}

/* ============ History ============ */

function HistoryTab({
  items,
  loading,
  error,
  reload,
  navigate,
}: {
  items: Borrowing[] | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  navigate: (v: View) => void;
}) {
  return (
    <div>
      <TabHeading kicker="Archive" title="Borrowing History" sub="Every book you have returned through the circulation desk." />

      {error ? <ErrorBox message={error} onRetry={reload} /> : null}

      {loading && !items ? (
        <ListSkeleton rows={4} />
      ) : !error && items && items.length === 0 ? (
        <EmptyState
          icon={<History className="h-6 w-6" />}
          title="No borrowing history yet"
          hint="Your returned loans will be listed here after your first visit to the desk."
          action={
            <Button className="bg-teal-action text-white hover:bg-teal-action-dark" onClick={() => navigate({ name: "explore" })}>
              <Search className="mr-2 h-4 w-4" /> Find a book
            </Button>
          }
        />
      ) : !error && items ? (
        <div className="rounded-xl border border-teal-deep/10 bg-panel shadow-teal-soft">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-teal-deep/10 hover:bg-transparent">
                  <TableHead className="text-ink-soft">Book</TableHead>
                  <TableHead className="text-ink-soft">Issue date</TableHead>
                  <TableHead className="text-ink-soft">Returned date</TableHead>
                  <TableHead className="text-ink-soft">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((b) => (
                  <TableRow key={b.id} className="border-teal-deep/10">
                    <TableCell className="max-w-[280px]">
                      <p className="truncate font-medium text-ink">{b.book.title}</p>
                      <p className="truncate text-xs text-ink-soft">{b.book.author}</p>
                    </TableCell>
                    <TableCell className="text-sm text-ink">{fmtDate(b.issueDate)}</TableCell>
                    <TableCell className="text-sm text-ink">{fmtDate(b.returnDate)}</TableCell>
                    <TableCell>
                      <StatusBadge status="RETURNED" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ============ Reservations ============ */

const ACTIVE_RESERVATION_STATUSES = ["PENDING", "APPROVED", "READY"];

function ReservationsTab({
  items,
  loading,
  error,
  reload,
  reservationLimit,
  onCancel,
  navigate,
}: {
  items: Reservation[] | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  reservationLimit: number;
  onCancel: (r: Reservation) => void;
  navigate: (v: View) => void;
}) {
  /* the limit counts only live holds — cancelled, expired, completed and
     rejected reservations never occupy a slot */
  const activeCount = (items ?? []).filter((r) => ACTIVE_RESERVATION_STATUSES.includes(r.status)).length;

  return (
    <div>
      <TabHeading
        kicker="Holds"
        title="Reservations"
        sub={`You can have up to ${reservationLimit} active reservation${reservationLimit === 1 ? "" : "s"} at a time. Cancel or complete an existing reservation to make a new one.`}
      />

      {error ? <ErrorBox message={error} onRetry={reload} /> : null}

      {!error && items ? (
        <p className="mb-3 flex items-center gap-2 text-xs text-ink-soft" aria-live="polite">
          <span className="shadow-teal-soft inline-flex items-center gap-1.5 rounded-full border border-teal-deep/15 bg-panel px-3 py-1 font-medium text-ink">
            <Bookmark className="h-3.5 w-3.5 text-teal-action" />
            Active reservations: {activeCount} of {reservationLimit}
          </span>
        </p>
      ) : null}

      {loading && !items ? (
        <ListSkeleton rows={3} />
      ) : !error && items && items.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="h-6 w-6" />}
          title="No reservations"
          hint="Reserve a title that is checked out and the librarian will hold a copy for you."
          action={
            <Button className="bg-teal-action text-white hover:bg-teal-action-dark" onClick={() => navigate({ name: "explore" })}>
              <Search className="mr-2 h-4 w-4" /> Browse catalogue
            </Button>
          }
        />
      ) : !error && items ? (
        <div className="rounded-xl border border-teal-deep/10 bg-panel shadow-teal-soft">
          <ul className="cs-scroll-teal max-h-96 divide-y divide-teal-deep/10 overflow-y-auto">
            {items.map((r) => {
              const decided = r.status !== "PENDING";
              const cancellable = r.status === "PENDING" || r.status === "APPROVED";
              const inQueue = r.status === "PENDING" || r.status === "APPROVED";
              return (
                <li key={r.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-ink">{r.book.title}</p>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="mt-0.5 truncate text-xs text-ink-soft">{r.book.author}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <DateLine>Requested {fmtDate(r.requestedAt)}</DateLine>
                      {r.book.shelfLocation ? (
                        <span className="text-[11px] text-ink-soft">Shelf {r.book.shelfLocation}</span>
                      ) : null}
                      {typeof r.queuePosition === "number" && inQueue ? (
                        <span className={chipTeal}>
                          <Bookmark className="h-3 w-3" /> Queue position #{r.queuePosition}
                        </span>
                      ) : inQueue ? (
                        <span className={chipNeutral}>Queue position not available yet</span>
                      ) : null}
                    </div>
                    {r.note ? <p className="mt-1.5 text-xs italic text-ink-soft">Note: {r.note}</p> : null}
                    {decided ? (
                      <p className="mt-1.5 text-xs text-ink-soft">
                        Reviewed by {r.decidedBy?.name ?? "library staff"}
                        {r.decidedAt ? ` on ${fmtDate(r.decidedAt)}` : ""}
                      </p>
                    ) : (
                      <p className="mt-1.5 text-xs text-ink-soft">Awaiting librarian review</p>
                    )}
                  </div>
                  {cancellable ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="border-coral/50 shrink-0 text-coral-deep hover:bg-coral-tint hover:text-coral-deep"
                      onClick={() => onCancel(r)}
                    >
                      <X className="mr-1.5 h-3.5 w-3.5" /> Cancel
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/* ============ Wishlist ============ */

function WishlistTab({
  items,
  loading,
  error,
  reload,
  onUnsave,
  navigate,
}: {
  items: SavedItem[] | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  onUnsave: (bookId: string) => void | Promise<void>;
  navigate: (v: View) => void;
}) {
  return (
    <div>
      <TabHeading kicker="Saved" title="Wishlist" sub="Books you saved for later. Tap a cover to see details and availability." />

      {error ? <ErrorBox message={error} onRetry={reload} /> : null}

      {loading && !items ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[3/4] w-full rounded-xl bg-teal-tint/70" />
          ))}
        </div>
      ) : !error && items && items.length === 0 ? (
        <EmptyState
          icon={<Heart className="h-6 w-6" />}
          title="Your wishlist is empty"
          hint="Tap the bookmark icon on any book in the catalogue to save it here."
          action={
            <Button className="bg-teal-action text-white hover:bg-teal-action-dark" onClick={() => navigate({ name: "explore" })}>
              <Search className="mr-2 h-4 w-4" /> Browse catalogue
            </Button>
          }
        />
      ) : !error && items ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {items.map((s) => (
            <div key={s.id} className="card-teal rounded-xl p-3">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => navigate({ name: "book", bookId: s.book.id })}
                  className="block w-full"
                  aria-label={`View saved book ${s.book.title}`}
                >
                  <BookCover book={s.book} className="aspect-[3/4] w-full" />
                </button>
                <BookmarkButton
                  saved
                  className="absolute right-2 top-2 z-10 h-8 w-8 bg-panel/90"
                  onClick={() => onUnsave(s.book.id)}
                />
              </div>
              <p className="mt-2 line-clamp-2 text-sm font-medium leading-snug text-ink">{s.book.title}</p>
              <p className="line-clamp-1 text-xs text-ink-soft">{s.book.author}</p>
              <div className="mt-1.5">
                <AvailabilityBadge available={s.book.availableCopies} total={s.book.totalCopies} />
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ============ Requests (purchase suggestions) ============ */

function RequestsTab({
  purchases,
  purchasesLoading,
  purchasesError,
  reloadPurchases,
  onDashRefetch,
}: {
  purchases: PurchaseRequest[] | null;
  purchasesLoading: boolean;
  purchasesError: string | null;
  reloadPurchases: () => void;
  onDashRefetch: () => void;
}) {
  const [purchaseOpen, setPurchaseOpen] = useState(false);

  return (
    <div>
      <TabHeading
        kicker="Suggestions"
        title="Purchase Suggestions"
        sub="Suggest titles the library should add to its collection. The librarian reviews every suggestion."
      />

      <div className="rounded-xl border border-teal-deep/10 bg-panel shadow-teal-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-deep/10 p-4 sm:px-5">
          <div>
            <h3 className="font-display font-bold text-ink">Your suggestions</h3>
            <p className="text-xs text-ink-soft">Track whether a suggested title was approved for purchase.</p>
          </div>
          <Button size="sm" className="bg-teal-action text-white hover:bg-teal-action-dark" onClick={() => setPurchaseOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> Suggest a book
          </Button>
        </div>

        {purchasesError ? (
          <div className="p-4">
            <ErrorBox message={purchasesError} onRetry={reloadPurchases} />
          </div>
        ) : purchasesLoading && !purchases ? (
          <div className="p-4">
            <ListSkeleton rows={3} height="h-14" />
          </div>
        ) : purchases && purchases.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title="No suggestions yet"
              hint="Missing a title for your coursework? Suggest it and the library will review the purchase."
            />
          </div>
        ) : purchases ? (
          <ul className="cs-scroll-teal max-h-96 divide-y divide-teal-deep/10 overflow-y-auto">
            {purchases.map((p) => (
              <li key={p.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{p.title}</p>
                    <p className="truncate text-xs text-ink-soft">
                      {p.author}
                      {p.isbn ? ` · ISBN ${p.isbn}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-teal-deep/15 bg-aqua px-2 py-0.5 text-[11px] text-ink-soft">{p.subject}</span>
                    <StatusBadge status={p.status} />
                  </div>
                </div>
                {p.reason ? <p className="mt-1.5 line-clamp-2 text-sm text-ink-soft">{p.reason}</p> : null}
                {p.adminNote ? (
                  <p className="mt-2 rounded-lg border border-coral/40 bg-coral-tint px-2.5 py-1.5 text-xs text-coral-deep">
                    Librarian note: {p.adminNote}
                  </p>
                ) : null}
                <p className="mt-1.5 text-[11px] text-ink-soft">Submitted {fmtDate(p.createdAt)}</p>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <p className="mt-4 text-sm text-ink-soft">
        Looking to swap a borrowed book instead? Use the{" "}
        <button
          type="button"
          className="font-medium text-teal-action underline underline-offset-2 hover:text-teal-action-dark"
          onClick={() => {
            const el = document.querySelector<HTMLButtonElement>("[data-tab='exchange']");
            el?.click();
          }}
        >
          Book Exchange
        </button>{" "}
        tab.
      </p>

      <PurchaseDialog
        open={purchaseOpen}
        onOpenChange={setPurchaseOpen}
        onDone={() => {
          reloadPurchases();
          onDashRefetch();
        }}
      />
    </div>
  );
}

/* ============ Book exchange (student) ============ */

function ExchangeTab({
  exchanges,
  loading,
  error,
  reload,
  loans,
  loansLoading,
  onDashRefetch,
}: {
  exchanges: Exchange[] | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  loans: Borrowing[];
  loansLoading: boolean;
  onDashRefetch: () => void;
}) {
  const [exchangeOpen, setExchangeOpen] = useState(false);
  const active = (exchanges ?? []).filter((x) => x.status === "PENDING");
  const history = (exchanges ?? []).filter((x) => x.status !== "PENDING");

  return (
    <div>
      <TabHeading
        kicker="Swap desk"
        title="Book Exchange"
        sub="Hand in a borrowed book and request an approved replacement — reviewed by the library desk."
      />

      <div className="space-y-5">
        <Alert className="border-teal-action/30 bg-teal-tint/60">
          <Handshake className="h-4 w-4 text-teal-action" />
          <AlertTitle className="text-ink">Librarian approval required</AlertTitle>
          <AlertDescription className="text-ink-soft">
            Every exchange is reviewed and completed at the circulation desk. Submitted requests stay in
            &ldquo;awaiting librarian approval&rdquo; until the desk decides. This workflow is separate from
            reservations — reserve a title there if you simply want a copy held for pickup.
          </AlertDescription>
        </Alert>

        {/* Books eligible for exchange */}
        <div className="rounded-xl border border-teal-deep/10 bg-panel shadow-teal-soft">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-deep/10 p-4 sm:px-5">
            <div>
              <h3 className="font-display font-bold text-ink">Books you can offer</h3>
              <p className="text-xs text-ink-soft">Only books you currently hold on loan can be offered for exchange.</p>
            </div>
            <Button
              size="sm"
              className="bg-teal-action text-white hover:bg-teal-action-dark"
              onClick={() => setExchangeOpen(true)}
              disabled={loans.length === 0}
            >
              <ArrowLeftRight className="mr-1.5 h-4 w-4" /> Request an exchange
            </Button>
          </div>
          {loansLoading && loans.length === 0 ? (
            <div className="p-4">
              <ListSkeleton rows={2} height="h-14" />
            </div>
          ) : loans.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<BookUp2 className="h-5 w-5" />}
                title="No active loans to offer"
                hint="Borrow a book first — once it is issued to you it becomes exchange-eligible."
              />
            </div>
          ) : (
            <ul className="divide-y divide-teal-deep/10">
              {loans.map((l) => {
                const dl = dueLabel(l.dueDate, l.daysLeft ?? 0);
                return (
                  <li key={l.id} className="flex items-center gap-3 p-4">
                    <BookCover book={l.book} className="aspect-[3/4] w-9 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{l.book.title}</p>
                      <p className="truncate text-xs text-ink-soft">
                        Copy {l.copy?.accessionNumber ?? "—"} · {dl.text}
                      </p>
                    </div>
                    <Badge variant="outline" className="shrink-0 border-teal-action/40 bg-teal-tint text-[11px] text-teal-action">
                      Exchange-eligible
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Submitted requests */}
        <div className="rounded-xl border border-teal-deep/10 bg-panel shadow-teal-soft">
          <div className="border-b border-teal-deep/10 p-4 sm:px-5">
            <h3 className="font-display font-bold text-ink">Your exchange requests</h3>
            <p className="text-xs text-ink-soft">Approval or rejection status is shown here once the librarian reviews it.</p>
          </div>
          {error ? (
            <div className="p-4">
              <ErrorBox message={error} onRetry={reload} />
            </div>
          ) : loading && !exchanges ? (
            <div className="p-4">
              <ListSkeleton rows={2} height="h-14" />
            </div>
          ) : exchanges && exchanges.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<ArrowLeftRight className="h-5 w-5" />}
                title="No exchange requests yet"
                hint="Offer one of your borrowed books above and the librarian will review the swap."
              />
            </div>
          ) : exchanges ? (
            <div className="p-4 sm:px-5">
              {active.length > 0 ? (
                <>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-coral-deep">Awaiting review</p>
                  <ul className="mt-2 divide-y divide-teal-deep/10 rounded-lg border border-teal-deep/10">
                    {active.map((x) => (
                      <ExchangeRow key={x.id} x={x} />
                    ))}
                  </ul>
                </>
              ) : null}
              {history.length > 0 ? (
                <>
                  <p className="mt-5 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">History</p>
                  <ul className="cs-scroll-teal mt-2 max-h-72 divide-y divide-teal-deep/10 overflow-y-auto rounded-lg border border-teal-deep/10">
                    {history.map((x) => (
                      <ExchangeRow key={x.id} x={x} />
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <ExchangeDialog
        open={exchangeOpen}
        onOpenChange={setExchangeOpen}
        loans={loans}
        onDone={() => {
          reload();
          onDashRefetch();
        }}
      />
    </div>
  );
}

function ExchangeRow({ x }: { x: Exchange }) {
  return (
    <li className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="max-w-[220px] truncate text-sm font-medium text-ink">{x.offeredBook.title}</span>
          <ArrowRight className="h-4 w-4 shrink-0 text-coral" />
          {x.requestedBook ? (
            <span className="max-w-[220px] truncate text-sm font-medium text-ink">{x.requestedBook.title}</span>
          ) : (
            <span className="text-sm italic text-ink-soft">Supervised return — no replacement</span>
          )}
        </div>
        <p className="mt-1 text-[11px] text-ink-soft">
          Submitted {fmtDate(x.createdAt)}
          {x.status !== "PENDING" && x.decidedBy
            ? ` · Reviewed by ${x.decidedBy.name}${x.decidedAt ? ` on ${fmtDate(x.decidedAt)}` : ""}`
            : " · Awaiting librarian approval"}
        </p>
      </div>
      <StatusBadge status={x.status} />
    </li>
  );
}

/* ---------- Purchase dialog ---------- */

function PurchaseDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: () => void;
}) {
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [isbn, setIsbn] = useState("");
  const [subject, setSubject] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const next: Record<string, string> = {};
    if (!title.trim()) next.title = "Book title is required.";
    if (!author.trim()) next.author = "Author is required.";
    if (!subject.trim()) next.subject = "Subject area is required.";
    if (!reason.trim()) next.reason = "Tell the library why this book is needed.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setBusy(true);
    const ok = await runMutation(
      () =>
        api("purchase-requests", {
          method: "POST",
          json: {
            title: title.trim(),
            author: author.trim(),
            ...(isbn.trim() ? { isbn: isbn.trim() } : {}),
            subject: subject.trim(),
            reason: reason.trim(),
          },
        }),
      "Suggestion submitted for review"
    );
    setBusy(false);
    if (ok) {
      setTitle("");
      setAuthor("");
      setIsbn("");
      setSubject("");
      setReason("");
      onOpenChange(false);
      onDone();
    }
  };

  const err = (k: string) => (errors[k] ? <p className="text-xs font-medium text-coral-deep">{errors[k]}</p> : null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-ink">Suggest a book</DialogTitle>
          <DialogDescription>
            The librarian reviews every suggestion and decides whether to purchase the title.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pr-title">Book title</Label>
              <Input id="pr-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
              {err("title")}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pr-author">Author</Label>
              <Input id="pr-author" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Author" />
              {err("author")}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pr-isbn">ISBN (optional)</Label>
              <Input id="pr-isbn" value={isbn} onChange={(e) => setIsbn(e.target.value)} placeholder="ISBN" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pr-subject">Subject</Label>
              <Input id="pr-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Data Structures" />
              {err("subject")}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pr-reason">Reason</Label>
            <Textarea
              id="pr-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why should the library add this title? Mention the course or syllabus need."
              rows={3}
            />
            {err("reason")}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy} className="bg-teal-action text-white hover:bg-teal-action-dark">
            {busy ? <Spinner className="mr-2" /> : null}
            Submit suggestion
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Exchange dialog ---------- */

function ExchangeDialog({
  open,
  onOpenChange,
  loans,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  loans: Borrowing[];
  onDone: () => void;
}) {
  const [offeredLoanId, setOfferedLoanId] = useState("");
  const [requestedBookId, setRequestedBookId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<BookSummary[]>([]);
  const [searching, setSearching] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const r = await api<{ items: BookSummary[] }>(`books?query=${encodeURIComponent(q)}&perPage=8`);
        setResults(r.items);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const submit = async () => {
    setError(null);
    if (!offeredLoanId) {
      setError("Choose the borrowed book you are offering.");
      return;
    }
    const offered = loans.find((l) => l.id === offeredLoanId);
    if (!offered) {
      setError("Could not match the offered book — please pick again.");
      return;
    }
    setBusy(true);
    const ok = await runMutation(
      () =>
        api("exchanges", {
          method: "POST",
          json: {
            offeredBookId: offered.book.id,
            ...(requestedBookId ? { requestedBookId } : {}),
            ...(note.trim() ? { note: note.trim() } : {}),
          },
        }),
      "Exchange request submitted"
    );
    setBusy(false);
    if (ok) {
      setOfferedLoanId("");
      setRequestedBookId(null);
      setSearch("");
      setResults([]);
      setNote("");
      onOpenChange(false);
      onDone();
    }
  };

  const selectedBook = results.find((b) => b.id === requestedBookId) ?? null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-ink">Request an exchange</DialogTitle>
          <DialogDescription>
            Offer a book you currently hold. The librarian approves and completes the swap at the desk.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ex-offered">Book you are offering</Label>
            {loans.length === 0 ? (
              <p className="rounded-lg border border-dashed border-teal-deep/20 bg-aqua px-3 py-2.5 text-xs text-ink-soft">
                You have no active loans to offer. Borrow a book first, then request an exchange.
              </p>
            ) : (
              <Select value={offeredLoanId} onValueChange={setOfferedLoanId}>
                <SelectTrigger id="ex-offered" className="w-full" aria-label="Book you are offering">
                  <SelectValue placeholder="Choose one of your borrowed books" />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  {loans.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.book.title}
                      {l.copy?.accessionNumber ? ` — Copy ${l.copy.accessionNumber}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ex-search">Requested book (optional)</Label>
            {selectedBook ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-action/40 bg-teal-tint px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{selectedBook.title}</p>
                  <p className="truncate text-xs text-ink-soft">{selectedBook.author}</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Clear selected book"
                  onClick={() => {
                    setRequestedBookId(null);
                    setSearch("");
                    setResults([]);
                  }}
                >
                  <X className="h-4 w-4 text-ink-soft" />
                </Button>
              </div>
            ) : (
              <>
                <Input
                  id="ex-search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search the catalogue by title or author"
                />
                {search.trim().length >= 2 ? (
                  <div className="cs-scroll-teal max-h-40 overflow-y-auto rounded-lg border border-teal-deep/15">
                    {searching ? (
                      <p className="flex items-center gap-2 px-3 py-2.5 text-xs text-ink-soft">
                        <Spinner className="text-teal-action" /> Searching the catalogue…
                      </p>
                    ) : results.length === 0 ? (
                      <p className="px-3 py-2.5 text-xs text-ink-soft">No books matched your search.</p>
                    ) : (
                      <ul className="divide-y divide-teal-deep/10">
                        {results.map((b) => (
                          <li key={b.id}>
                            <button
                              type="button"
                              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition hover:bg-teal-tint/60"
                              onClick={() => setRequestedBookId(b.id)}
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-medium text-ink">{b.title}</span>
                                <span className="block truncate text-xs text-ink-soft">{b.author}</span>
                              </span>
                              <AvailabilityBadge available={b.availableCopies} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : null}
              </>
            )}
            <p className="text-[11px] text-ink-soft">
              Leave empty for a supervised return with no replacement.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ex-note">Note for the librarian (optional)</Label>
            <Textarea
              id="ex-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Anything the librarian should know about this exchange."
              rows={2}
            />
          </div>

          {error ? <p className="text-sm font-medium text-coral-deep">{error}</p> : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || loans.length === 0} className="bg-teal-action text-white hover:bg-teal-action-dark">
            {busy ? <Spinner className="mr-2" /> : null}
            Submit request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ============ Library Guide Tab ============ */

const NOT_CONFIGURED = "Not yet configured – contact the librarian";

function policyDisplay(value: string | number | null | undefined, formatter?: (v: string | number) => string): { text: string; configured: boolean } {
  if (value === null || value === undefined || String(value).trim() === "") {
    return { text: NOT_CONFIGURED, configured: false };
  }
  return { text: formatter ? formatter(value) : String(value), configured: true };
}

function LibraryGuideTab({
  settings,
  goTab,
  navigate,
}: {
  settings: LibSettings;
  goTab: (t: StudentTab) => void;
  navigate: (v: View) => void;
}) {
  const holidayLimit = policyDisplay(settings.holidayBorrowLimit, (v) => `${v} additional book${Number(v) === 1 ? "" : "s"}`);
  const holidayReturn = policyDisplay(settings.holidayReturnRule);
  const maxFine = policyDisplay(settings.maxFine, (v) => `₹${v}`);
  const openingHours = policyDisplay(settings.openingHours);
  const holidayNotices = policyDisplay(settings.holidayNotices);

  const faqs: { q: string; a: string }[] = [
    {
      q: "What happens if I return a book late?",
      a: `An overdue fine of ₹${settings.finePerDay} per day applies after the due date${maxFine.configured ? ` (capped at ${maxFine.text})` : ""}. Overdue loans also prevent new checkouts or renewals until cleared at the library desk.`,
    },
    {
      q: "Can I renew a borrowed book?",
      a: `Yes, up to ${settings.maxRenewals} time${settings.maxRenewals === 1 ? "" : "s"} from My Borrowed Books, provided the book is not overdue and has no pending reservations from other students.`,
    },
    {
      q: "Can I reserve an unavailable book?",
      a: `Yes. Open the book in Explore Books and place a reservation (up to ${settings.reservationLimit} active reservations). Once a copy is returned and approved, it is held at the desk for ${settings.reservationHoldDays} day${settings.reservationHoldDays === 1 ? "" : "s"}.`,
    },
    {
      q: "What happens if I lose a book?",
      a: "Report the loss immediately at the Central Library Help Desk so daily overdue fines stop accruing. You will be asked to replace the book with the same or newer edition or pay the replacement cost as assessed by the librarian.",
    },
    {
      q: "How can I contact the librarian?",
      a: `Visit the Library Help Desk in the Central Library building during working hours${openingHours.configured ? ` (${openingHours.text.replace(/\n+/g, "; ")})` : ""}, or submit a request from your portal.`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Last updated */}
      <div className="flex flex-col gap-3 rounded-2xl border border-teal-deep/10 bg-panel p-5 shadow-teal-soft sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-coral-deep">
            <span className="ornament-coral" aria-hidden="true" /> Official Rules &amp; Policies
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold text-ink">CampusShelf Library Guide</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Circulation limits, fine rules, conduct expectations, and timings synced directly from Library Administration.
          </p>
        </div>
        <div className="shrink-0 rounded-xl border border-teal-action/25 bg-aqua px-3.5 py-2 text-xs text-ink">
          <span className="block font-semibold text-teal-action-dark">Policy Last Updated</span>
          <span className="mt-0.5 block font-mono text-[11px] text-ink-soft">
            {settings.updatedAt ? fmtDateTime(settings.updatedAt) : "Verified active configuration"}
          </span>
        </div>
      </div>

      {/* Key Highlight Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-teal-action/25 bg-gradient-to-br from-aqua to-panel p-4 shadow-teal-soft">
          <p className="text-xs font-medium text-ink-soft">Regular Borrow Limit</p>
          <p className="mt-1 font-display text-2xl font-bold text-ink">{settings.borrowLimit} books</p>
          <p className="mt-0.5 text-xs text-ink-soft">Loan period: {settings.loanDays} days</p>
        </div>
        <div className="rounded-xl border border-teal-action/25 bg-gradient-to-br from-aqua to-panel p-4 shadow-teal-soft">
          <p className="text-xs font-medium text-ink-soft">Overdue Fine</p>
          <p className="mt-1 font-display text-2xl font-bold text-coral-deep">₹{settings.finePerDay} / day</p>
          <p className="mt-0.5 text-xs text-ink-soft">
            Max fine: {maxFine.configured ? maxFine.text : "Not configured"}
          </p>
        </div>
        <div className="rounded-xl border border-teal-action/25 bg-gradient-to-br from-aqua to-panel p-4 shadow-teal-soft">
          <p className="text-xs font-medium text-ink-soft">Renewals Allowed</p>
          <p className="mt-1 font-display text-2xl font-bold text-ink">{settings.maxRenewals}x</p>
          <p className="mt-0.5 text-xs text-ink-soft">Extends due date if unreserved</p>
        </div>
        <div className="rounded-xl border border-teal-action/25 bg-gradient-to-br from-aqua to-panel p-4 shadow-teal-soft">
          <p className="text-xs font-medium text-ink-soft">Reservations</p>
          <p className="mt-1 font-display text-2xl font-bold text-ink">{settings.reservationLimit} max</p>
          <p className="mt-0.5 text-xs text-ink-soft">Collect within {settings.reservationHoldDays} days</p>
        </div>
      </div>

      {/* 1–7 Policy Sections Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* 1. Book Borrowing Rules */}
        <article className="rounded-2xl border border-teal-deep/10 bg-panel p-5 shadow-teal-soft">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
            <BookUp2 className="h-5 w-5 text-teal-action" /> 1. Book Borrowing Rules
          </h3>
          <dl className="mt-3 space-y-2.5 text-sm">
            <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
              <dt className="text-ink-soft">Maximum books per student</dt>
              <dd className="font-semibold text-ink">{settings.borrowLimit} books</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
              <dt className="text-ink-soft">Standard borrowing period</dt>
              <dd className="font-semibold text-ink">{settings.loanDays} days</dd>
            </div>
            <div className="pt-1 text-xs leading-relaxed text-ink-soft">
              <strong className="text-ink">Eligibility &amp; Conditions:</strong> Active enrolled students with a valid USN and no unresolved overdue holds may borrow physical copies through the circulation desk.
            </div>
          </dl>
        </article>

        {/* 2. Holiday Borrowing Rules */}
        <article className="rounded-2xl border border-teal-deep/10 bg-panel p-5 shadow-teal-soft">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
            <GraduationCap className="h-5 w-5 text-teal-action" /> 2. Holiday Borrowing Rules
          </h3>
          <dl className="mt-3 space-y-2.5 text-sm">
            <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
              <dt className="text-ink-soft">Additional holiday books</dt>
              <dd className={holidayLimit.configured ? "font-semibold text-ink" : "italic text-ink-soft"}>
                {holidayLimit.text}
              </dd>
            </div>
            <div className="border-b border-teal-deep/10 pb-2">
              <dt className="text-ink-soft">Issue dates &amp; return deadline</dt>
              <dd className={`mt-1 ${holidayReturn.configured ? "font-medium text-ink" : "italic text-ink-soft"}`}>
                {holidayReturn.text}
              </dd>
            </div>
            <div className="pt-1 text-xs leading-relaxed text-ink-soft">
              <strong className="text-ink">Eligible Students &amp; Conditions:</strong> Students in good standing without pending overdue books or unpaid fines may apply at the desk prior to semester breaks.
            </div>
          </dl>
        </article>

        {/* 3. Fine Policy */}
        <article className="rounded-2xl border border-teal-deep/10 bg-panel p-5 shadow-teal-soft">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
            <AlertTriangle className="h-5 w-5 text-coral-deep" /> 3. Fine Policy
          </h3>
          <dl className="mt-3 space-y-2.5 text-sm">
            <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
              <dt className="text-ink-soft">Fine per overdue day</dt>
              <dd className="font-semibold text-coral-deep">₹{settings.finePerDay} / day</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
              <dt className="text-ink-soft">Maximum fine</dt>
              <dd className={maxFine.configured ? "font-semibold text-ink" : "italic text-ink-soft"}>
                {maxFine.text}
              </dd>
            </div>
            <div className="space-y-1.5 pt-1 text-xs leading-relaxed text-ink-soft">
              <p><strong className="text-ink">Calculation:</strong> Overdue days &times; ₹{settings.finePerDay} starting the day after the due date{maxFine.configured ? `, capped at ${maxFine.text}` : ""}.</p>
              <p><strong className="text-ink">Damaged or Lost Books:</strong> Report immediately to the librarian; replacement with the same/newer edition or assessed replacement cost is required.</p>
            </div>
          </dl>
        </article>

        {/* 4. Renewal and Reservation Rules */}
        <article className="rounded-2xl border border-teal-deep/10 bg-panel p-5 shadow-teal-soft">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
            <RefreshCcw className="h-5 w-5 text-teal-action" /> 4. Renewal &amp; Reservation Rules
          </h3>
          <dl className="mt-3 space-y-2.5 text-sm">
            <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
              <dt className="text-ink-soft">Maximum renewals per loan</dt>
              <dd className="font-semibold text-ink">{settings.maxRenewals} renewals</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
              <dt className="text-ink-soft">Active reservation limit</dt>
              <dd className="font-semibold text-ink">{settings.reservationLimit} books</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
              <dt className="text-ink-soft">Collection hold period</dt>
              <dd className="font-semibold text-ink">{settings.reservationHoldDays} days</dd>
            </div>
            <p className="pt-1 text-xs leading-relaxed text-ink-soft">
              <strong className="text-ink">Cancellation &amp; Expiry:</strong> You may cancel pending reservations anytime. Approved holds expire automatically if not collected within {settings.reservationHoldDays} days.
            </p>
          </dl>
        </article>

        {/* 5. Library Conduct */}
        <article className="rounded-2xl border border-teal-deep/10 bg-panel p-5 shadow-teal-soft">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
            <ScrollText className="h-5 w-5 text-teal-action" /> 5. Library Conduct
          </h3>
          <ul className="mt-3 space-y-2 text-sm text-ink-soft">
            <li>• <strong className="text-ink">Maintain Silence:</strong> Keep phones on silent and speak softly in reading zones.</li>
            <li>• <strong className="text-ink">Handle Books Carefully:</strong> Do not mark, fold pages, or remove barcode/RFID labels.</li>
            <li>• <strong className="text-ink">Food &amp; Drinks:</strong> Food and open beverages are not permitted inside reading and stack areas.</li>
            <li>• <strong className="text-ink">Study Areas &amp; Equipment:</strong> Keep desks clean and return reference materials to designated trolleys after use.</li>
          </ul>
        </article>

        {/* 6. Digital Library Rules */}
        <article className="rounded-2xl border border-teal-deep/10 bg-panel p-5 shadow-teal-soft">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
            <BookMarked className="h-5 w-5 text-teal-action" /> 6. Digital Library Rules
          </h3>
          <ul className="mt-3 space-y-2 text-sm text-ink-soft">
            <li>• <strong className="text-ink">Academic Use:</strong> Digital resources, syllabus PDFs, and question papers are for personal academic study only.</li>
            <li>• <strong className="text-ink">Downloads &amp; Printing:</strong> Respect per-resource download permissions; bulk automated downloading is prohibited.</li>
            <li>• <strong className="text-ink">Copyright &amp; Redistribution:</strong> Do not redistribute, re-upload, or commercially share copyrighted textbooks or faculty notes.</li>
          </ul>
        </article>
      </div>

      {/* 7. Library Timings and Holidays */}
      <article className="rounded-2xl border border-teal-deep/10 bg-panel p-5 shadow-teal-soft">
        <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
          <History className="h-5 w-5 text-teal-action" /> 7. Library Timings &amp; Holidays
        </h3>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-teal-deep/10 bg-mist/60 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-teal-action-dark">Opening Hours &amp; Working Days</p>
            <div className="mt-2.5 overflow-hidden rounded-lg border border-teal-deep/10 bg-panel">
              <table className="w-full text-left text-sm">
                <tbody className="divide-y divide-teal-deep/10">
                  <tr>
                    <th scope="row" className="px-3 py-2 font-semibold text-ink">Monday to Friday</th>
                    <td className="px-3 py-2 text-right font-medium text-teal-action-dark">9:00 AM – 5:00 PM</td>
                  </tr>
                  <tr>
                    <th scope="row" className="px-3 py-2 font-semibold text-ink">Saturday</th>
                    <td className="px-3 py-2 text-right font-medium text-teal-action-dark">9:00 AM – 5:00 PM</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {openingHours.configured ? (
              <p className="mt-2.5 whitespace-pre-line text-xs leading-relaxed text-ink-soft">
                <strong className="text-ink">Additional note:</strong> {openingHours.text}
              </p>
            ) : null}
          </div>
          <div className="rounded-xl border border-teal-deep/10 bg-mist/60 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-coral-deep">Holiday Schedule &amp; Announcements</p>
            <p className={`mt-2 whitespace-pre-line text-sm leading-relaxed ${holidayNotices.configured ? "text-ink" : "italic text-ink-soft"}`}>
              {holidayNotices.text}
            </p>
          </div>
        </div>
      </article>

      {/* 8. Frequently Asked Questions */}
      <article className="rounded-2xl border border-teal-deep/10 bg-panel p-5 shadow-teal-soft">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-ink">8. Frequently Asked Questions</h3>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => goTab("borrowed")}>My Borrowed Books</Button>
            <Button variant="outline" size="sm" onClick={() => navigate({ name: "explore" })}>Explore Books</Button>
          </div>
        </div>
        <div className="mt-4 divide-y divide-teal-deep/10">
          {faqs.map((item) => (
            <div key={item.q} className="py-3 first:pt-0 last:pb-0">
              <p className="text-sm font-semibold text-ink">{item.q}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">{item.a}</p>
            </div>
          ))}
        </div>
      </article>
    </div>
  );
}
