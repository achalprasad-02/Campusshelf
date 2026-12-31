"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  BookOpen,
  CalendarPlus,
  FileText,
  FileX,
  Info,
  Lock,
  MapPin,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Trash2,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  AvailabilityBadge,
  BackButton,
  BookmarkButton,
  BookCover,
  ConfirmDialog,
  DocumentViewerDialog,
  EmptyState,
  ErrorBox,
  PageLoader,
  PreviewAccessBadge,
  StatusBadge,
  api,
  runMutation,
  useAsyncData,
  type BookSummary,
  type ViewerDoc,
} from "../ui";
import { BookReaderDialog, type BookReaderTarget } from "../BookReaderDialog";
import { useApp } from "../context";

/* ---------------- types ---------------- */

type SubjectInfo = NonNullable<BookSummary["subject"]> & { scheme?: string | null };

type BookDetailBook = BookSummary & {
  description?: string;
  subject?: SubjectInfo | null;
  copies?: { id: string; status: string }[];
};

type BookDetailResponse = {
  book: BookDetailBook | null;
  saved: boolean;
  myReservation: { status: string } | null;
};

type MultiSourceEntry = {
  provider: string;
  accessType: "FULL" | "PREVIEW" | "BORROW" | "INFO_ONLY" | "DISCOVERY";
  matchConfidence: string;
  url: string;
  embeddable: boolean;
  viewerKind: "CAMPUSSHELF_PDF" | "GOOGLE_BOOKS" | "EXTERNAL";
  license?: string | null;
  note: string;
  editionMatched?: string | null;
};

type AlternativeOpenTextbook = {
  provider: string;
  title: string;
  authors: string;
  url: string;
  license: string;
  note: string;
};

type LinkableResource = {
  id: string;
  title: string;
  type: string;
  link: string;
  sourceName: string | null;
  documentType: string | null;
  subject: { code: string; name: string } | null;
};

type BookOnlineAccess = {
  bookId: string;
  overallStatus:
    | "FULL_ONLINE_ACCESS"
    | "LIMITED_PREVIEW"
    | "ONLINE_BORROWING"
    | "PHYSICAL_ONLY"
    | "UNAVAILABLE";
  googleVolumeId: string | null;
  isbn: string | null;
  isbn10: string | null;
  edition: string | null;
  viewability: "ALL_PAGES" | "PARTIAL" | "NO_PAGES" | "UNKNOWN";
  embeddable: boolean;
  embeddedMode: "FULL" | "PARTIAL" | "NONE";
  viewerIdentifier: string | null;
  previewLink: string | null;
  webReaderLink: string | null;
  infoLink: string | null;
  apiStatus: "LIVE" | "CACHED" | "RATE_LIMITED" | "UNAVAILABLE" | "NO_IDENTIFIER";
  availableCopies: number;
  totalCopies: number;
  isExpired: boolean;
  digitalLicense: string | null;
  digitalExpiresAt: string | null;
  digitalResourceId: string | null;
  digitalUnavailableReason: string | null;
  sources: MultiSourceEntry[];
  alternatives: AlternativeOpenTextbook[];
  campusDigital: {
    available: boolean;
    status: string;
    url: string | null;
    title: string | null;
    sourceName: string | null;
    documentType: string | null;
    note: string | null;
  };
};

type CopyRow = {
  id: string;
  accessionNumber: string;
  status: string;
  conditionNote?: string | null;
  borrowings: { user: { name: string; loginId: string } }[];
};

type CopiesResponse = {
  book: { id: string; title: string };
  copies: CopyRow[];
};

type RecentBook = { id: string; title: string; author: string; ts: number };

type EditFormState = {
  title: string;
  author: string;
  publisher: string;
  shelfLocation: string;
  edition: string;
  description: string;
};

const emptyEditForm: EditFormState = {
  title: "",
  author: "",
  publisher: "",
  shelfLocation: "",
  edition: "",
  description: "",
};

const copyStatusActions: { status: string; label: string }[] = [
  { status: "AVAILABLE", label: "Mark available" },
  { status: "RESERVED", label: "Mark reserved" },
  { status: "DAMAGED", label: "Mark damaged" },
];

export default function BookDetail({ bookId }: { bookId: string }) {
  const { navigate, session, authLoading } = useApp();
  const isStudent = session?.role === "STUDENT";
  const isStaff = session?.role === "LIBRARIAN" || session?.role === "ADMIN";

  /* ---------------- book data ---------------- */
  const bookData = useAsyncData<BookDetailResponse>(
    () =>
      !session || authLoading
        ? Promise.resolve({ book: null, saved: false, myReservation: null })
        : api(`books/${bookId}`),
    [bookId, session?.id, authLoading],
  );
  const { data, loading, error } = bookData;
  const book = data?.book ?? null;

  /* ---------------- reservation dialog ---------------- */
  const [reserveOpen, setReserveOpen] = useState(false);
  const [reserveNote, setReserveNote] = useState("");
  const [reserving, setReserving] = useState(false);

  /* ---------------- wishlist ---------------- */
  const toggleSaved = async () => {
    try {
      const res = await api<{ saved: boolean }>("saved-books", {
        method: "POST",
        json: { bookId },
      });
      toast.success(res.saved ? "Saved to your wishlist" : "Removed from your wishlist");
      if (data) bookData.setData({ ...data, saved: res.saved });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    }
  };

  /* ---------------- reserve ---------------- */
  const submitReservation = async () => {
    setReserving(true);
    const ok = await runMutation(
      () =>
        api("reservations", {
          method: "POST",
          json: { bookId, note: reserveNote.trim() ? reserveNote.trim() : undefined },
        }),
      book && book.availableCopies > 0
        ? "Request sent — the librarian reviews every request and will confirm shortly"
        : "Added to the waitlist — the librarian will hold a copy for you when one returns",
    );
    setReserving(false);
    if (ok) {
      setReserveOpen(false);
      setReserveNote("");
      bookData.refetch();
    }
  };

  /* ---------------- online access & embedded reader ---------------- */
  const [onlineAccess, setOnlineAccess] = useState<BookOnlineAccess | null>(null);
  const [onlineAccessLoading, setOnlineAccessLoading] = useState(true);
  const [readerTarget, setReaderTarget] = useState<BookReaderTarget | null>(null);
  const [docViewerTarget, setDocViewerTarget] = useState<ViewerDoc | null>(null);

  const loadOnlineAccess = useCallback(() => {
    if (!session || authLoading) {
      setOnlineAccessLoading(false);
      return Promise.resolve();
    }
    setOnlineAccessLoading(true);
    return api<BookOnlineAccess>(`books/${bookId}/online-access`)
      .then((res) => setOnlineAccess(res))
      .catch(() => setOnlineAccess(null))
      .finally(() => setOnlineAccessLoading(false));
  }, [bookId, session, authLoading]);

  useEffect(() => {
    void loadOnlineAccess();
  }, [loadOnlineAccess]);

  /* ---------------- digital access management (staff) ---------------- */
  const [digitalOpen, setDigitalOpen] = useState(false);
  const [digitalStatusInput, setDigitalStatusInput] = useState("SOFT_COPY_NOT_AVAILABLE");
  const [digitalUrlInput, setDigitalUrlInput] = useState("");
  const [digitalResourceIdInput, setDigitalResourceIdInput] = useState("");
  const [digitalLicenseInput, setDigitalLicenseInput] = useState("");
  const [digitalExpiresInput, setDigitalExpiresInput] = useState("");
  const [digitalNoteInput, setDigitalNoteInput] = useState("");
  const [digitalUnavailableInput, setDigitalUnavailableInput] = useState("");
  const [linkableResources, setLinkableResources] = useState<LinkableResource[]>([]);
  const [savingDigital, setSavingDigital] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);

  useEffect(() => {
    if (!digitalOpen || !isStaff || !book) return;
    setDigitalStatusInput(book.digitalStatus ?? "SOFT_COPY_NOT_AVAILABLE");
    setDigitalUrlInput(book.digitalUrl ?? "");
    setDigitalResourceIdInput(onlineAccess?.digitalResourceId ?? "");
    setDigitalLicenseInput(onlineAccess?.digitalLicense ?? "");
    setDigitalExpiresInput(
      onlineAccess?.digitalExpiresAt ? onlineAccess.digitalExpiresAt.slice(0, 10) : "",
    );
    setDigitalNoteInput(book.digitalNote ?? "");
    setDigitalUnavailableInput(onlineAccess?.digitalUnavailableReason ?? "");
    api<{ resources: LinkableResource[] }>(`books/${bookId}/linkable-resources`)
      .then((res) => setLinkableResources(res.resources ?? []))
      .catch(() => setLinkableResources([]));
  }, [digitalOpen, isStaff, book, bookId, onlineAccess]);

  const saveDigitalAccess = async () => {
    setSavingDigital(true);
    const ok = await runMutation(
      () =>
        api(`books/${bookId}/digital-access`, {
          method: "PUT",
          json: {
            digitalStatus: digitalStatusInput,
            digitalUrl: digitalUrlInput.trim() || null,
            digitalResourceId: digitalResourceIdInput || null,
            digitalLicense: digitalLicenseInput.trim() || null,
            digitalExpiresAt: digitalExpiresInput.trim() || null,
            digitalNote: digitalNoteInput.trim() || null,
            digitalUnavailableReason: digitalUnavailableInput.trim() || null,
          },
        }),
      "Digital access settings updated",
    );
    setSavingDigital(false);
    if (ok) {
      setDigitalOpen(false);
      bookData.refetch();
      void loadOnlineAccess();
    }
  };

  const handleDigitalPdfUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingPdf(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (digitalLicenseInput.trim()) fd.append("license", digitalLicenseInput.trim());
      if (digitalExpiresInput.trim()) fd.append("expiresAt", digitalExpiresInput.trim());
      if (digitalNoteInput.trim()) fd.append("note", digitalNoteInput.trim());
      const res = await fetch(`/api/books/${bookId}/digital-upload`, {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as { error?: string; url?: string };
      if (!res.ok) {
        toast.error(json.error || "Could not upload PDF");
      } else {
        toast.success("Licensed PDF uploaded and linked to this book");
        if (json.url) {
          setDigitalStatusInput("READ_ONLINE");
          setDigitalUrlInput(json.url);
        }
        bookData.refetch();
        void loadOnlineAccess();
      }
    } catch {
      toast.error("Network error while uploading PDF");
    } finally {
      setUploadingPdf(false);
    }
  };

  /* ---------------- copies management (staff) ---------------- */
  const [copiesOpen, setCopiesOpen] = useState(false);
  const [copiesData, setCopiesData] = useState<CopiesResponse | null>(null);
  const [copiesLoading, setCopiesLoading] = useState(false);
  const [copiesError, setCopiesError] = useState<string | null>(null);
  const [addCount, setAddCount] = useState("1");
  const [addingCopies, setAddingCopies] = useState(false);
  const [deleteCopyId, setDeleteCopyId] = useState<string | null>(null);

  const loadCopies = useCallback(async () => {
    setCopiesLoading(true);
    setCopiesError(null);
    try {
      setCopiesData(await api<CopiesResponse>(`books/${bookId}/copies`));
    } catch (err) {
      setCopiesError(err instanceof Error ? err.message : "Failed to load copies");
    } finally {
      setCopiesLoading(false);
    }
  }, [bookId]);

  useEffect(() => {
    if (copiesOpen) void loadCopies();
  }, [copiesOpen, loadCopies]);

  const updateCopyStatus = async (copyId: string, status: string) => {
    const ok = await runMutation(
      () => api(`copies/${copyId}`, { method: "PATCH", json: { status } }),
      `Copy marked ${status.toLowerCase()}`,
    );
    if (ok) {
      await loadCopies();
      bookData.refetch();
    }
  };

  const confirmDeleteCopy = async () => {
    if (!deleteCopyId) return;
    const ok = await runMutation(
      () => api(`copies/${deleteCopyId}`, { method: "DELETE" }),
      "Copy deleted from the catalogue",
    );
    if (ok) {
      setDeleteCopyId(null);
      await loadCopies();
      bookData.refetch();
    }
  };

  const addCopies = async () => {
    const count = Math.max(1, Math.min(50, Math.floor(Number(addCount) || 0)));
    if (!Number.isFinite(count) || count < 1) {
      toast.error("Enter a valid number of copies");
      return;
    }
    setAddingCopies(true);
    const ok = await runMutation(
      () => api("copies", { method: "POST", json: { bookId, count } }),
      `Added ${count} cop${count === 1 ? "y" : "ies"} to the shelf`,
    );
    setAddingCopies(false);
    if (ok) {
      setAddCount("1");
      await loadCopies();
      bookData.refetch();
    }
  };

  /* ---------------- edit details (staff) ---------------- */
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<EditFormState>(emptyEditForm);
  const [savingDetails, setSavingDetails] = useState(false);

  useEffect(() => {
    if (editOpen && book) {
      setEditForm({
        title: book.title ?? "",
        author: book.author ?? "",
        publisher: book.publisher ?? "",
        shelfLocation: book.shelfLocation ?? "",
        edition: book.edition ?? "",
        description: book.description ?? "",
      });
    }
  }, [editOpen, book]);

  const saveDetails = async () => {
    if (!editForm.title.trim() || !editForm.author.trim()) {
      toast.error("Title and author are required");
      return;
    }
    setSavingDetails(true);
    const ok = await runMutation(
      () => api(`books/${bookId}`, { method: "PUT", json: editForm }),
      "Book details updated",
    );
    setSavingDetails(false);
    if (ok) {
      setEditOpen(false);
      bookData.refetch();
    }
  };

  /* ---------------- back to the catalogue ---------------- */
  /* When the book was opened from Explore Books, going back through history
     restores that entry — filters, results and scroll position come back
     with it (Explore consumes the return marker after the pop). A deep link
     falls back safely to a fresh catalogue. */
  const backToCatalogue = () => {
    let fromExplore = false;
    try {
      fromExplore = sessionStorage.getItem("cs_nav_from_explore") === "1";
    } catch {
      // storage unavailable — treat as a direct visit
    }
    if (fromExplore && window.history.length > 1) {
      window.history.back();
    } else {
      try {
        sessionStorage.removeItem("cs_nav_from_explore");
      } catch {
        // ignore
      }
      navigate({ name: "explore" });
    }
  };

  /* ---------------- remove book (staff) ---------------- */
  const [removeOpen, setRemoveOpen] = useState(false);
  const removeBook = async () => {
    const ok = await runMutation(
      () => api(`books/${bookId}`, { method: "DELETE" }),
      "Book removed from the catalogue",
    );
    if (ok) navigate({ name: "explore" });
  };

  /* ---------------- digital book access ----------------
     One section, one honest status. The URL — when present — is a verified
     link to this exact title (author/publisher/openly-licensed source); no
     subject-level or lookalike resources are ever shown here. */

  /* ---------------- recently viewed (student) ---------------- */
  const trackedBookRef = useRef<string | null>(null);

  useEffect(() => {
    if (!book || session?.role !== "STUDENT") return;
    // server-side recently-viewed feed (once per book per mount)
    if (trackedBookRef.current !== book.id) {
      trackedBookRef.current = book.id;
      void api("recently-viewed", {
        method: "POST",
        json: { itemType: "BOOK", itemId: book.id, title: book.title },
      }).catch(() => undefined);
    }
    // local shelf-history used by the student dashboard quick list
    try {
      const raw = localStorage.getItem("cs_recent_books");
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      const list: RecentBook[] = Array.isArray(parsed) ? (parsed as RecentBook[]) : [];
      const rest = list.filter((entry) => entry && entry.id !== book.id);
      const next: RecentBook[] = [
        { id: book.id, title: book.title, author: book.author, ts: Date.now() },
        ...rest,
      ].slice(0, 8);
      localStorage.setItem("cs_recent_books", JSON.stringify(next));
    } catch {
      // storage unavailable — ignore
    }
  }, [book, session?.role]);

  /* ---------------- render ---------------- */

  if (authLoading || (loading && !data)) {
    return <PageLoader />;
  }
  if (!session) {
    return (
      <div className="bg-mist">
        <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
          <div className="rounded-2xl border border-teal-deep/15 bg-panel p-8 text-center shadow-teal-soft">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-teal-tint text-teal-deep">
              <Lock className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 font-display text-2xl font-bold text-ink">Login Required</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              Please log in to your CampusShelf account to explore books, access academic resources, view question papers and browse student projects.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button variant="outline" onClick={backToCatalogue}>
                Back
              </Button>
              <Button
                className="bg-teal-action font-medium text-white hover:bg-teal-action-dark"
                onClick={() =>
                  navigate({
                    name: "auth",
                    mode: "login",
                    returnTo: `/?view=book&id=${encodeURIComponent(bookId)}`,
                  })
                }
              >
                Login
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-mist">
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <ErrorBox message={error} onRetry={() => void bookData.reload()} />
          <div className="mt-4 text-center">
            <Button variant="ghost" className="text-ink-soft hover:bg-teal-tint hover:text-ink" onClick={() => navigate({ name: "explore" })}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Back to catalogue
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!book) {
    return (
      <div className="bg-mist">
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <EmptyState
            icon={<FileText className="h-6 w-6" />}
            title="Book not found"
            hint="This title may have been removed from the catalogue."
            action={
              <Button variant="outline" className="border-teal-action/40 text-teal-action hover:bg-teal-tint" onClick={() => navigate({ name: "explore" })}>
                Browse the catalogue
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const copyStatusList = book.copies ?? [];
  const studentCopies = isStudent && !isStaff ? copyStatusList : [];
  const totalCopies = book.totalCopies ?? copyStatusList.length;
  /* issued = total copies held by borrowers right now (total minus what is on the shelf) */
  const issuedCount = Math.max(0, totalCopies - book.availableCopies);

  const details: [string, ReactNode][] = [
    ["ISBN", book.isbn || "—"],
    ["Publisher", book.publisher || "—"],
    ["Edition", book.edition || "—"],
    ["Shelf / rack", book.shelfLocation || "—"],
    ["Total copies", book.totalCopies ?? "—"],
    ["Available now", <span key="av" className="text-sage">{book.availableCopies}</span>],
    ["Currently issued", <span key="is" className={issuedCount > 0 ? "text-coral-deep" : ""}>{issuedCount}</span>],
  ];

  /* digital access is driven by the book's verified status field — never a guessed link */
  const digital = {
    status: book.digitalStatus ?? "SOFT_COPY_NOT_AVAILABLE",
    url: book.digitalUrl ?? null,
    note:
      book.digitalNote ??
      (book.digitalStatus === "SOFT_COPY_NOT_AVAILABLE" || !book.digitalStatus
        ? "No verified online copy is available for this title. It remains available as a physical library book — check the shelf or request a copy from the library."
        : "Digital access requires institutional or publisher permission. The library does not link unauthorised copies."),
  };

  const subjectCodeLabel = book.subject
    ? book.subject.code
      ? `${book.subject.code} — ${book.subject.name}`
      : `${book.subject.name} (code not published)`
    : "your subject";

  return (
    <div className="bg-mist">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {/* ---------------- back ---------------- */}
        <BackButton onClick={backToCatalogue} />

        <div className="mt-4 grid gap-6 lg:grid-cols-[300px_1fr]">
          {/* ---------------- left column: cover + teal availability panel ---------------- */}
          <div>
            <div className="card-teal rounded-xl p-4">
              <BookCover book={book} className="aspect-[3/4] w-full rounded-lg shadow-md" />
              {book.shelfLocation ? (
                <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-ink-soft">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-action" /> Shelf {book.shelfLocation}
                </p>
              ) : null}
            </div>

            <div className="mt-4 rounded-xl bg-teal-deep p-4 text-mist shadow-teal-soft" aria-label="Physical availability">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist/70">
                Physical availability
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <div className="glass-teal rounded-lg p-2.5 text-center">
                  <p className="font-display text-xl font-bold leading-none text-white tabular-nums">{totalCopies}</p>
                  <p className="mt-1 text-[11px] text-mist/75">Total copies</p>
                </div>
                <div className="glass-teal rounded-lg p-2.5 text-center">
                  <p className="font-display text-xl font-bold leading-none text-white tabular-nums">{book.availableCopies}</p>
                  <p className="mt-1 flex items-center justify-center gap-1 text-[11px] text-mist/75">
                    <span className="h-1.5 w-1.5 rounded-full bg-sage" aria-hidden="true" /> On shelf
                  </p>
                </div>
                <div className="glass-teal rounded-lg p-2.5 text-center">
                  <p className="font-display text-xl font-bold leading-none text-white tabular-nums">{issuedCount}</p>
                  <p className="mt-1 flex items-center justify-center gap-1 text-[11px] text-mist/75">
                    <span className="h-1.5 w-1.5 rounded-full bg-coral" aria-hidden="true" /> Issued
                  </p>
                </div>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-mist/70">
                Issued copies return to the shelf when the borrower checks them in at the desk.
              </p>
            </div>
          </div>

          {/* ---------------- right column ---------------- */}
          <div className="space-y-5">
            <div className="card-teal rounded-xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <AvailabilityBadge available={book.availableCopies} total={book.totalCopies} />
                {book.category ? (
                  <Badge variant="outline" className="border-teal-deep/20 bg-aqua text-[11px] text-teal-deep">
                    {book.category.name}
                  </Badge>
                ) : null}
              </div>

              <h1 className="mt-3 font-display text-3xl font-bold leading-tight text-ink">{book.title}</h1>
              <p className="mt-1 text-base text-ink-soft">by {book.author}</p>

              <div className="mt-3 flex flex-wrap gap-2">
                {book.subject ? (
                  <>
                    {book.subject.code ? (
                      <Badge variant="outline" className="border-teal-action/30 bg-teal-tint text-[11px] font-semibold text-teal-deep">
                        {book.subject.code} · {book.subject.name}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-coral/40 bg-coral-tint text-[11px] font-medium text-coral-deep">
                        Code not published · {book.subject.name}
                      </Badge>
                    )}
                    {book.subject.scheme ? (
                      <Badge variant="outline" className="border-teal-deep/20 bg-aqua text-[11px] font-medium text-teal-deep">
                        {book.subject.scheme}
                      </Badge>
                    ) : null}
                  </>
                ) : null}
                {book.department ? (
                  <Badge variant="outline" className="border-teal-deep/20 bg-panel text-[11px] text-ink-soft">
                    {book.department.code} — {book.department.name}
                  </Badge>
                ) : null}
              </div>

              {book.description ? (
                <p className="mt-4 max-w-3xl text-sm leading-relaxed text-ink-soft">
                  {book.description}
                </p>
              ) : null}

            {/* ---------------- Online Access (Multi-Source) ---------------- */}
            <div className="mt-5 rounded-xl border border-teal-deep/15 bg-aqua/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-deep/80">
                  Online Access
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onlineAccess ? (
                    <Badge
                      variant={onlineAccess.overallStatus === "FULL_ONLINE_ACCESS" ? "default" : "outline"}
                      className={
                        onlineAccess.overallStatus === "FULL_ONLINE_ACCESS"
                          ? "border-0 bg-sage px-2.5 text-[10.5px] font-semibold text-white"
                          : onlineAccess.overallStatus === "LIMITED_PREVIEW"
                            ? "border-gold/60 bg-gold/15 px-2.5 text-[10.5px] font-semibold text-gold-deep"
                            : onlineAccess.overallStatus === "ONLINE_BORROWING"
                              ? "border-teal-action/40 bg-teal-tint px-2.5 text-[10.5px] font-semibold text-teal-deep"
                              : onlineAccess.overallStatus === "PHYSICAL_ONLY"
                                ? "border-sage/40 bg-sage/10 px-2.5 text-[10.5px] font-semibold text-sage"
                                : "border-coral/40 bg-coral-tint px-2.5 text-[10.5px] font-semibold text-coral-deep"
                      }
                    >
                      {onlineAccess.overallStatus === "FULL_ONLINE_ACCESS"
                        ? "Full Online Access"
                        : onlineAccess.overallStatus === "LIMITED_PREVIEW"
                          ? "Limited Preview"
                          : onlineAccess.overallStatus === "ONLINE_BORROWING"
                            ? "Online Borrowing Available"
                            : onlineAccess.overallStatus === "PHYSICAL_ONLY"
                              ? "Physical Copy Available"
                              : "Online Access Unavailable"}
                    </Badge>
                  ) : (
                    <PreviewAccessBadge
                      previewStatus={book.previewStatus}
                      digitalStatus={digital.status}
                    />
                  )}
                  <Badge
                    variant="outline"
                    className={
                      book.availableCopies > 0
                        ? "border-sage/40 bg-sage/10 text-[10px] font-medium text-sage"
                        : "border-terracotta/40 bg-terracotta/10 text-[10px] font-medium text-terracotta"
                    }
                  >
                    {book.availableCopies > 0
                      ? `Physical Copy Available (${book.availableCopies})`
                      : "Physical Copies Issued"}
                  </Badge>
                </div>
              </div>

              {onlineAccessLoading ? (
                <p className="mt-2.5 text-xs text-ink-soft">
                  Checking CampusShelf Digital Library, Google Books, Open Library, OAPEN, OpenStax &amp; LibreTexts…
                </p>
              ) : (
                <>
                  {onlineAccess?.isExpired ? (
                    <div className="mt-2.5 rounded-lg border border-coral/40 bg-coral-tint px-3 py-2 text-xs text-coral-deep">
                      The previously linked digital access expired
                      {onlineAccess.digitalExpiresAt
                        ? ` on ${onlineAccess.digitalExpiresAt.slice(0, 10)}`
                        : ""}
                      . Library staff must renew or replace the link before online reading is re-enabled.
                    </div>
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center gap-2.5">
                    {/* 1. CampusShelf internal PDF / Digital Library copy */}
                    {onlineAccess?.campusDigital.available && onlineAccess.campusDigital.url ? (
                      <Button
                        type="button"
                        onClick={() =>
                          setDocViewerTarget({
                            title: onlineAccess.campusDigital.title ?? book.title,
                            url: onlineAccess.campusDigital.url!,
                            sourceName: onlineAccess.campusDigital.sourceName,
                            documentType: onlineAccess.campusDigital.documentType,
                            metaBadges: [
                              book.author,
                              book.edition ? book.edition : "CampusShelf Digital Copy",
                            ],
                          })
                        }
                        className="h-10 gap-2 rounded-lg bg-teal-action px-4 text-sm font-medium text-white hover:bg-teal-action-dark"
                      >
                        <BookOpen className="h-4 w-4" /> Read Online
                      </Button>
                    ) : null}

                    {/* 2. Verified full-access open source (OAPEN / OpenStax / LibreTexts / Open Library Full) */}
                    {!onlineAccess?.campusDigital.available &&
                      (() => {
                        const fullExternal = onlineAccess?.sources.find(
                          (s) => s.accessType === "FULL" && s.viewerKind !== "GOOGLE_BOOKS",
                        );
                        if (!fullExternal) return null;
                        if (fullExternal.viewerKind === "CAMPUSSHELF_PDF") {
                          return (
                            <Button
                              type="button"
                              onClick={() =>
                                setDocViewerTarget({
                                  title: book.title,
                                  url: fullExternal.url,
                                  sourceName: fullExternal.provider,
                                  documentType: "PDF",
                                  metaBadges: [book.author, fullExternal.license ?? "Open Access"],
                                })
                              }
                              className="h-10 gap-2 rounded-lg bg-teal-action px-4 text-sm font-medium text-white hover:bg-teal-action-dark"
                            >
                              <BookOpen className="h-4 w-4" /> Read Online ({fullExternal.provider})
                            </Button>
                          );
                        }
                        return (
                          <a
                            href={fullExternal.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-action px-4 text-sm font-medium text-white transition hover:bg-teal-action-dark"
                          >
                            <BookOpen className="h-4 w-4" /> Read Online ({fullExternal.provider})
                          </a>
                        );
                      })()}

                    {/* 3. Google Books Full Embedded Viewer */}
                    {onlineAccess?.embeddedMode === "FULL" && onlineAccess.viewerIdentifier ? (
                      <Button
                        type="button"
                        onClick={() =>
                          setReaderTarget({
                            title: book.title,
                            author: book.author,
                            edition: book.edition,
                            viewerIdentifier: onlineAccess.viewerIdentifier!,
                            embeddedMode: "FULL",
                            previewLink: onlineAccess.previewLink ?? onlineAccess.webReaderLink,
                            infoLink: onlineAccess.infoLink ?? book.infoLink,
                          })
                        }
                        className="h-10 gap-2 rounded-lg bg-teal-action px-4 text-sm font-medium text-white hover:bg-teal-action-dark"
                      >
                        <BookOpen className="h-4 w-4" />{" "}
                        {onlineAccess.campusDigital.available ? "Read on Google Books" : "Read Online"}
                      </Button>
                    ) : null}

                    {/* 4. Open Preview (Google Books Partial, Open Library Restricted, or Publisher Sample) */}
                    {onlineAccess?.embeddedMode === "PARTIAL" && onlineAccess.viewerIdentifier ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          setReaderTarget({
                            title: book.title,
                            author: book.author,
                            edition: book.edition,
                            viewerIdentifier: onlineAccess.viewerIdentifier!,
                            embeddedMode: "PARTIAL",
                            previewLink: onlineAccess.previewLink ?? onlineAccess.webReaderLink,
                            infoLink: onlineAccess.infoLink ?? book.infoLink,
                          })
                        }
                        className="h-10 gap-2 rounded-lg border-teal-action/40 bg-panel px-4 text-sm font-medium text-teal-action hover:bg-teal-tint"
                      >
                        <BookOpen className="h-4 w-4" /> Open Preview
                      </Button>
                    ) : null}

                    {onlineAccess?.embeddedMode === "NONE" &&
                    (onlineAccess.previewLink || onlineAccess.webReaderLink) ? (
                      <a
                        href={onlineAccess.previewLink ?? onlineAccess.webReaderLink ?? "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 items-center gap-2 rounded-lg border border-teal-action/40 bg-panel px-4 text-sm font-medium text-teal-action transition hover:bg-teal-tint"
                      >
                        <ExternalLink className="h-4 w-4" /> Open Preview
                      </a>
                    ) : null}

                    {!onlineAccess?.isExpired &&
                    !onlineAccess?.campusDigital.available &&
                    onlineAccess?.campusDigital.status === "PREVIEW_AVAILABLE" &&
                    onlineAccess.campusDigital.url ? (
                      <a
                        href={onlineAccess.campusDigital.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 items-center gap-2 rounded-lg border border-teal-action/40 bg-panel px-4 text-sm font-medium text-teal-action transition hover:bg-teal-tint"
                      >
                        <ExternalLink className="h-4 w-4" /> Open Preview
                      </a>
                    ) : null}

                    {/* 5. Online Borrowing Available (Open Library CDL) */}
                    {(() => {
                      const borrowSource = onlineAccess?.sources.find((s) => s.accessType === "BORROW");
                      if (!borrowSource) return null;
                      return (
                        <a
                          href={borrowSource.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-10 items-center gap-2 rounded-lg border border-teal-action/40 bg-panel px-4 text-sm font-medium text-teal-action transition hover:bg-teal-tint"
                        >
                          <ExternalLink className="h-4 w-4" /> Borrow Online ({borrowSource.provider})
                        </a>
                      );
                    })()}

                    {/* 6. Physical Availability shortcut */}
                    <a
                      href="#physical-availability-section"
                      className="inline-flex h-10 items-center gap-2 rounded-lg border border-teal-deep/20 bg-panel px-4 text-sm font-medium text-teal-deep transition hover:bg-teal-tint"
                    >
                      <MapPin className="h-4 w-4" /> View Physical Availability
                    </a>

                    {/* 7. Google Books Info Page (metadata only) */}
                    {(onlineAccess?.infoLink ?? book.infoLink) ? (
                      <a
                        href={onlineAccess?.infoLink ?? book.infoLink ?? "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 items-center gap-2 rounded-lg border border-teal-deep/20 bg-panel px-4 text-sm font-medium text-teal-deep transition hover:bg-teal-tint"
                      >
                        <ExternalLink className="h-4 w-4" /> View Book Information
                      </a>
                    ) : null}
                  </div>

                  {/* Verified Source & License Notes */}
                  {onlineAccess?.digitalLicense ? (
                    <p className="mt-2 text-[11px] font-medium text-teal-deep/80">
                      Licence: {onlineAccess.digitalLicense}
                      {onlineAccess.digitalExpiresAt
                        ? ` · Valid until ${onlineAccess.digitalExpiresAt.slice(0, 10)}`
                        : ""}
                    </p>
                  ) : null}

                  <p className="mt-2 text-xs leading-relaxed text-ink-soft">
                    {onlineAccess?.overallStatus === "FULL_ONLINE_ACCESS"
                      ? onlineAccess.campusDigital.note ??
                        "Verified full online reading is available for this edition."
                      : onlineAccess?.overallStatus === "LIMITED_PREVIEW"
                        ? "Limited preview only: publisher-permitted sample pages are available, not the complete textbook."
                        : onlineAccess?.overallStatus === "ONLINE_BORROWING"
                          ? "Controlled online borrowing is available through Open Library for this ISBN."
                          : onlineAccess?.overallStatus === "PHYSICAL_ONLY"
                            ? "No online reading copy is available for this title, but physical copies are available on the library shelf."
                            : onlineAccess?.digitalUnavailableReason ??
                              "Online access is currently unavailable for this edition. You can check the academic discovery portals or alternative open textbooks below."}
                  </p>

                  {/* Per-source breakdown (exact matches + discovery portals) */}
                  {onlineAccess && onlineAccess.sources.length > 0 ? (
                    <div className="mt-3 space-y-1.5 border-t border-teal-deep/10 pt-2.5">
                      <p className="text-[10.5px] font-semibold uppercase tracking-wider text-teal-deep/70">
                        Checked Sources &amp; Academic Discovery
                      </p>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {onlineAccess.sources.map((src, idx) => (
                          <div
                            key={`${src.provider}-${idx}`}
                            className="flex items-start justify-between gap-2 rounded-lg border border-teal-deep/10 bg-panel/80 px-2.5 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-teal-deep">{src.provider}</span>
                                <Badge variant="outline" className="px-1.5 py-0 text-[9.5px]">
                                  {src.accessType === "FULL"
                                    ? "Full Text"
                                    : src.accessType === "PREVIEW"
                                      ? "Preview"
                                      : src.accessType === "BORROW"
                                        ? "Borrow"
                                        : src.accessType === "DISCOVERY"
                                          ? "Portal Search"
                                          : "Info Only"}
                                </Badge>
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-soft">
                                {src.note}
                              </p>
                            </div>
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 text-[11px] font-medium text-teal-action hover:underline"
                            >
                              Open
                            </a>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Alternative Open Textbooks (clearly separated, never misrepresented as original) */}
                  {onlineAccess && onlineAccess.alternatives.length > 0 ? (
                    <div className="mt-3 space-y-1.5 border-t border-teal-deep/10 pt-2.5">
                      <p className="text-[10.5px] font-semibold uppercase tracking-wider text-teal-deep/70">
                        Related Alternative Open Textbooks (Not the Original Edition)
                      </p>
                      <div className="space-y-1.5">
                        {onlineAccess.alternatives.map((alt, idx) => (
                          <div
                            key={`${alt.provider}-${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-deep/10 bg-panel px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-medium text-ink">
                                {alt.title}{" "}
                                <span className="text-[11px] font-normal text-ink-soft">
                                  ({alt.provider} · {alt.license})
                                </span>
                              </p>
                              <p className="text-[11px] text-ink-soft">{alt.note}</p>
                            </div>
                            <a
                              href={alt.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-teal-action/40 bg-teal-tint/60 px-3 text-[11.5px] font-medium text-teal-deep hover:bg-teal-tint"
                            >
                              <ExternalLink className="h-3.5 w-3.5" /> View Alternative Open Textbook
                            </a>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </div>

              {/* ---------------- details ---------------- */}
              <div id="physical-availability-section" className="mt-5 max-w-2xl">
                <p className="font-display font-semibold text-ink">Details</p>
                <dl className="mt-2 divide-y divide-teal-deep/10">
                  {details.map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between gap-4 py-2 text-sm">
                      <dt className="text-ink-soft">{label}</dt>
                      <dd className="text-right font-medium text-ink">{value}</dd>
                    </div>
                  ))}
                  {book.sourceName ? (
                    <div className="flex items-center justify-between gap-4 py-2 text-sm">
                      <dt className="text-ink-soft">Record source</dt>
                      <dd className="text-right font-medium text-ink">{book.sourceName}</dd>
                    </div>
                  ) : null}
                </dl>
              </div>

              {/* ---------------- actions ---------------- */}
              <div className="mt-6">
                {isStudent && data ? (
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      {data.myReservation ? (
                        <>
                          <Button disabled variant="outline" className="h-10 border-teal-action/40 text-teal-action">
                            <CalendarPlus className="mr-2 h-4 w-4" /> Reservation active
                          </Button>
                          <span className="flex items-center gap-2 text-sm text-ink-soft">
                            Status: <StatusBadge status={data.myReservation.status} />
                          </span>
                        </>
                      ) : (
                        <Button
                          className={`h-10 bg-teal-action font-medium text-white hover:bg-teal-action-dark ${
                            book.availableCopies === 0 ? "shadow-teal-lift ring-2 ring-coral/50" : ""
                          }`}
                          onClick={() => setReserveOpen(true)}
                        >
                          <CalendarPlus className="mr-2 h-4 w-4" />
                          Reserve / Request this book
                        </Button>
                      )}
                      <BookmarkButton saved={data.saved} onClick={() => void toggleSaved()} className="h-10 w-10" />
                    </div>
                    {book.availableCopies > 0 && !data.myReservation ? (
                      <p className="mt-2 text-xs text-ink-soft">
                        Request a copy — the librarian will confirm and hold it at the circulation desk.
                      </p>
                    ) : null}
                    {book.availableCopies === 0 && !data.myReservation ? (
                      <p className="mt-2 text-xs text-ink-soft">
                        No copies are on the shelf right now — reserve to join the waitlist and the
                        librarian will hold a copy for you when one returns.
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {isStaff ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      className="border-teal-deep/30 text-teal-deep hover:bg-teal-deep hover:text-mist"
                      onClick={() => setCopiesOpen(true)}
                    >
                      <Package className="mr-2 h-4 w-4" /> Manage copies
                    </Button>
                    <Button
                      variant="outline"
                      className="border-teal-deep/30 text-teal-deep hover:bg-teal-deep hover:text-mist"
                      onClick={() => setEditOpen(true)}
                    >
                      <Pencil className="mr-2 h-4 w-4" /> Edit details
                    </Button>
                    <Button
                      variant="outline"
                      className="border-teal-deep/30 text-teal-deep hover:bg-teal-deep hover:text-mist"
                      onClick={() => setDigitalOpen(true)}
                    >
                      <BookOpen className="mr-2 h-4 w-4" /> Manage digital access
                    </Button>
                    <Button
                      variant="ghost"
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setRemoveOpen(true)}
                    >
                      <Trash2 className="mr-2 h-4 w-4" /> Remove book
                    </Button>
                  </div>
                ) : null}

                {!session ? (
                  <div className="flex max-w-xl flex-col items-start gap-3 rounded-xl border border-coral/40 bg-coral-tint p-4 sm:flex-row sm:items-center">
                    <Info className="h-5 w-5 shrink-0 text-coral-deep" />
                    <p className="flex-1 text-sm leading-relaxed text-coral-deep">
                      Sign in as a student to reserve books or save them to your wishlist.
                    </p>
                    <Button
                      className="bg-teal-action font-medium text-white hover:bg-teal-action-dark"
                      onClick={() => navigate({ name: "auth", mode: "login" })}
                    >
                      Login
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>

            {/* ---------------- per-copy status list (students) ---------------- */}
            {isStudent && studentCopies.length > 0 ? (
              <div className="card-teal rounded-xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-display font-semibold text-ink">Physical copies on this shelf</p>
                  <span className="text-xs text-ink-soft">
                    {book.availableCopies} available · {issuedCount} issued · {totalCopies} total
                  </span>
                </div>
                <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
                  {studentCopies.map((c, i) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-teal-deep/10 bg-panel px-3 py-2"
                    >
                      <span className="text-xs font-medium text-ink-soft">Copy {i + 1}</span>
                      <StatusBadge status={c.status} />
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-ink-soft">
                  Each physical copy is tracked individually — a copy marked Issued will return to the shelf
                  when the borrower returns it at the desk. Shelf location:{" "}
                  <span className="font-medium text-ink">{book.shelfLocation || "—"}</span>
                </p>
              </div>
            ) : null}

            {/* ---------------- question papers hand-off ---------------- */}
            <div className="card-teal flex flex-col gap-3 rounded-xl p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="flex items-center gap-2 font-display font-semibold text-ink">
                  <FileText className="h-4 w-4 text-teal-action" /> Looking for past exams?
                </p>
                <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                  Question papers live in the Papers section — search for{" "}
                  <span className="font-medium text-ink">{subjectCodeLabel}</span> there.
                </p>
              </div>
              <Button
                className="h-10 shrink-0 bg-teal-action font-medium text-white hover:bg-teal-action-dark"
                onClick={() => navigate({ name: "qp" })}
              >
                Question papers for this subject
              </Button>
            </div>
          </div>
        </div>

        {/* ---------------- reserve dialog ---------------- */}
        <Dialog open={reserveOpen} onOpenChange={setReserveOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="font-display text-ink">
                {book.availableCopies > 0 ? "Request a copy — librarian will confirm" : "Join the waitlist"}
              </DialogTitle>
              <DialogDescription>
                {book.availableCopies > 0
                  ? "Every request goes to the librarian for approval. A copy will be held for you at the circulation desk once it is confirmed."
                  : "All copies are checked out. The librarian reviews waitlist requests and will notify you when a copy is held for you."}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="reserve-note">Note for the librarian (optional)</Label>
              <Textarea
                id="reserve-note"
                value={reserveNote}
                onChange={(e) => setReserveNote(e.target.value)}
                placeholder="e.g. Needed for my DBMS lab record submission next week."
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setReserveOpen(false)} disabled={reserving}>
                Cancel
              </Button>
              <Button
                className="bg-teal-action font-medium text-white hover:bg-teal-action-dark"
                onClick={() => void submitReservation()}
                disabled={reserving}
              >
                {book.availableCopies > 0 ? "Send request" : "Join waitlist"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ---------------- manage copies dialog ---------------- */}
        <Dialog open={copiesOpen} onOpenChange={setCopiesOpen}>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle className="font-display text-ink">Manage copies</DialogTitle>
              <DialogDescription>
                Add physical copies, adjust individual copy status or remove damaged entries. Issued
                copies cannot be edited until they are returned.
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-wrap items-end gap-2">
              <div className="w-32">
                <Label htmlFor="add-copies-count">Add copies</Label>
                <Input
                  id="add-copies-count"
                  type="number"
                  min={1}
                  max={50}
                  value={addCount}
                  onChange={(e) => setAddCount(e.target.value)}
                />
              </div>
              <Button
                className="bg-teal-action font-medium text-white hover:bg-teal-action-dark"
                onClick={() => void addCopies()}
                disabled={addingCopies}
              >
                <Plus className="mr-2 h-4 w-4" /> Add copies
              </Button>
            </div>

            {copiesError ? (
              <ErrorBox message={copiesError} onRetry={() => void loadCopies()} />
            ) : copiesLoading && !copiesData ? (
              <div className="space-y-2">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full animate-pulse bg-teal-tint/70" />
                ))}
              </div>
            ) : (
              <div className="max-h-96 overflow-y-auto cs-scroll-teal rounded-lg border border-teal-deep/10">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[120px]">Accession no.</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="min-w-[140px]">Condition</TableHead>
                      <TableHead className="min-w-[120px]">Holder</TableHead>
                      <TableHead className="w-12" aria-label="Row actions" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(copiesData?.copies ?? []).map((c) => {
                      const holder = c.borrowings?.[0]?.user?.name;
                      return (
                        <TableRow key={c.id}>
                          <TableCell className="font-medium text-ink">{c.accessionNumber}</TableCell>
                          <TableCell>
                            <StatusBadge status={c.status} />
                          </TableCell>
                          <TableCell className="text-ink-soft">
                            {c.conditionNote || "—"}
                          </TableCell>
                          <TableCell className="text-ink-soft">
                            {holder ? `Held by ${holder}` : "On shelf"}
                          </TableCell>
                          <TableCell>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  aria-label={`Actions for copy ${c.accessionNumber}`}
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                {copyStatusActions.map((action) => (
                                  <DropdownMenuItem
                                    key={action.status}
                                    disabled={c.status === "ISSUED" || c.status === action.status}
                                    onClick={() => void updateCopyStatus(c.id, action.status)}
                                  >
                                    {action.label}
                                  </DropdownMenuItem>
                                ))}
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="text-destructive focus:text-destructive"
                                  onClick={() => setDeleteCopyId(c.id)}
                                >
                                  <Trash2 className="mr-2 h-4 w-4" /> Delete copy
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                    {(copiesData?.copies.length ?? 0) === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-8 text-center text-sm text-ink-soft">
                          No physical copies recorded yet — add some above.
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </TableBody>
                </Table>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* ---------------- edit details dialog ---------------- */}
        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="font-display text-ink">Edit book details</DialogTitle>
              <DialogDescription>
                Update catalogue metadata. Category, subject and department links stay unchanged.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="edit-title">Title</Label>
                <Input
                  id="edit-title"
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-author">Author</Label>
                <Input
                  id="edit-author"
                  value={editForm.author}
                  onChange={(e) => setEditForm({ ...editForm, author: e.target.value })}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="edit-publisher">Publisher</Label>
                  <Input
                    id="edit-publisher"
                    value={editForm.publisher}
                    onChange={(e) => setEditForm({ ...editForm, publisher: e.target.value })}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="edit-edition">Edition</Label>
                  <Input
                    id="edit-edition"
                    value={editForm.edition}
                    onChange={(e) => setEditForm({ ...editForm, edition: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-shelf">Shelf location</Label>
                <Input
                  id="edit-shelf"
                  value={editForm.shelfLocation}
                  onChange={(e) => setEditForm({ ...editForm, shelfLocation: e.target.value })}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-description">Description</Label>
                <Textarea
                  id="edit-description"
                  rows={3}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditOpen(false)} disabled={savingDetails}>
                Cancel
              </Button>
              <Button
                className="bg-teal-action font-medium text-white hover:bg-teal-action-dark"
                onClick={() => void saveDetails()}
                disabled={savingDetails}
              >
                Save changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ---------------- confirm: delete copy ---------------- */}
        <ConfirmDialog
          open={deleteCopyId !== null}
          onOpenChange={(open) => {
            if (!open) setDeleteCopyId(null);
          }}
          title="Delete this copy?"
          description={`Copy ${
            copiesData?.copies.find((c) => c.id === deleteCopyId)?.accessionNumber ?? ""
          } will be removed from the catalogue permanently.`}
          confirmLabel="Delete copy"
          destructive
          onConfirm={confirmDeleteCopy}
        />

        {/* ---------------- confirm: remove book ---------------- */}
        <ConfirmDialog
          open={removeOpen}
          onOpenChange={setRemoveOpen}
          title="Remove this book?"
          description="The title and its remaining copies will be removed from the catalogue. Books currently issued to students must be returned first."
          confirmLabel="Remove book"
          destructive
          onConfirm={removeBook}
        />

        {/* ---------------- staff: manage digital access ---------------- */}
        <Dialog open={digitalOpen} onOpenChange={setDigitalOpen}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle className="font-display text-ink">Manage digital access</DialogTitle>
              <DialogDescription>
                Configure authorised digital access, link an existing Digital Library resource, or mark expired/unavailable links.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="da-status">Access type</Label>
                <select
                  id="da-status"
                  value={digitalStatusInput}
                  onChange={(e) => setDigitalStatusInput(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="READ_ONLINE">Full Online Access (READ_ONLINE)</option>
                  <option value="ACCESS_VIA_PUBLISHER">Authorised Publisher / Author Link (ACCESS_VIA_PUBLISHER)</option>
                  <option value="PREVIEW_AVAILABLE">Limited Preview Only (PREVIEW_AVAILABLE)</option>
                  <option value="DIGITAL_ACCESS_RESTRICTED">Digital Access Restricted (DIGITAL_ACCESS_RESTRICTED)</option>
                  <option value="SOFT_COPY_NOT_AVAILABLE">Unavailable / Expired (SOFT_COPY_NOT_AVAILABLE)</option>
                </select>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="da-resource">Link existing Digital Library resource (optional)</Label>
                <select
                  id="da-resource"
                  value={digitalResourceIdInput}
                  onChange={(e) => {
                    const id = e.target.value;
                    setDigitalResourceIdInput(id);
                    const picked = linkableResources.find((r) => r.id === id);
                    if (picked) {
                      setDigitalUrlInput(picked.link);
                      if (digitalStatusInput === "SOFT_COPY_NOT_AVAILABLE") {
                        setDigitalStatusInput("READ_ONLINE");
                      }
                    }
                  }}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">— None selected —</option>
                  {linkableResources.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title} {r.subject?.code ? `(${r.subject.code})` : ""} — {r.type}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="da-url">Authorised digital book URL</Label>
                <Input
                  id="da-url"
                  placeholder="https://... or /uploads/books/..."
                  value={digitalUrlInput}
                  onChange={(e) => setDigitalUrlInput(e.target.value)}
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="da-upload">Upload licensed PDF (optional, max 25 MB)</Label>
                <Input
                  id="da-upload"
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={uploadingPdf}
                  onChange={(e) => void handleDigitalPdfUpload(e.target.files?.[0] ?? null)}
                />
                {uploadingPdf ? (
                  <p className="text-xs text-ink-soft">Uploading licensed PDF…</p>
                ) : null}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="da-license">Source &amp; licence info</Label>
                  <Input
                    id="da-license"
                    placeholder="e.g. CC BY 4.0 / Campus Licence"
                    value={digitalLicenseInput}
                    onChange={(e) => setDigitalLicenseInput(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="da-expires">Access expiry date (optional)</Label>
                  <Input
                    id="da-expires"
                    type="date"
                    value={digitalExpiresInput}
                    onChange={(e) => setDigitalExpiresInput(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="da-note">Access note</Label>
                <Textarea
                  id="da-note"
                  rows={2}
                  placeholder="Notes on edition, open licence, or reading instructions"
                  value={digitalNoteInput}
                  onChange={(e) => setDigitalNoteInput(e.target.value)}
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="da-unavail">Unavailable / expired reason (optional)</Label>
                <Input
                  id="da-unavail"
                  placeholder="e.g. Publisher link expired or restricted to campus IP"
                  value={digitalUnavailableInput}
                  onChange={(e) => setDigitalUnavailableInput(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDigitalOpen(false)} disabled={savingDigital}>
                Cancel
              </Button>
              <Button
                className="bg-teal-action font-medium text-white hover:bg-teal-action-dark"
                onClick={() => void saveDigitalAccess()}
                disabled={savingDigital}
              >
                Save digital access
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ---------------- Google Books Embedded Viewer ---------------- */}
        <BookReaderDialog
          open={Boolean(readerTarget)}
          onOpenChange={(open) => {
            if (!open) setReaderTarget(null);
          }}
          target={readerTarget}
        />

        {/* ---------------- CampusShelf Digital Library Viewer ---------------- */}
        <DocumentViewerDialog
          open={Boolean(docViewerTarget)}
          onOpenChange={(open) => {
            if (!open) setDocViewerTarget(null);
          }}
          doc={docViewerTarget}
        />
      </div>
    </div>
  );
}
