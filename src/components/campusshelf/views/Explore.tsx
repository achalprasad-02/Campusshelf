"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  MapPin,
  Search,
  SearchX,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AvailabilityBadge,
  BookmarkButton,
  BookCover,
  EmptyState,
  ErrorBox,
  LoginRequiredDialog,
  PageHeader,
  PreviewAccessBadge,
  api,
  runMutation,
  useAsyncData,
  type BookSummary,
} from "../ui";
import { clearPopNavigation, peekPopNavigation, useApp } from "../context";

/* Explore Books — the physical library catalogue. Cards focus on genuine
   academic books and their bibliographic details; availability comes from the
   shelf, borrowing and reservation flows are unchanged.

   Catalogue state (department, subject, search, page) lives in the URL, so
   opening a book and coming back — with the back arrow or the browser Back
   button — restores the exact same filters, results and scroll position. */

/* ---------------- types ---------------- */

type FilterDepartment = {
  id: string;
  code: string;
  name: string;
  bookCount: number;
  hasVerifiedData?: boolean;
  dataNote?: string | null;
};
type FilterSubject = { id: string; code: string | null; name: string; semester: number; bookCount: number };
type FiltersResponse = { departments: FilterDepartment[]; subjectsByDepartment: Record<string, FilterSubject[]> };
type BooksResponse = {
  items: BookSummary[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
};
type SavedResponse = { items: { id: string; book: BookSummary }[] };

/* The two former controls (sorting, page size) are gone — the catalogue keeps
   a fixed alphabetical order and a fixed page size, driven by the API. */
const CATALOGUE_SORT = "title";
const CATALOGUE_PER_PAGE = 15;

/* ---------------- URL state helpers ---------------- */

type CatalogueUrlState = {
  department: string | null; // department code, e.g. "CSE"
  subject: string | null; // subject code, or "id:<subjectId>" when VTU has no code
  q: string | null;
  page: number | null;
};

function readCatalogueUrl(): CatalogueUrlState {
  const params = new URLSearchParams(window.location.search);
  const pageNum = parseInt(params.get("page") || "", 10);
  return {
    department: params.get("department"),
    subject: params.get("subject"),
    q: params.get("q"),
    page: Number.isFinite(pageNum) && pageNum > 1 ? pageNum : null,
  };
}

function buildCatalogueParams(state: CatalogueUrlState): URLSearchParams {
  const p = new URLSearchParams();
  if (state.department) p.set("department", state.department);
  if (state.subject) p.set("subject", state.subject);
  if (state.q) p.set("q", state.q);
  if (state.page && state.page > 1) p.set("page", String(state.page));
  return p;
}

/* Pure read — nothing is removed here, so StrictMode's double render is safe.
   Cleanup happens in a mount effect right after initialisation. */
function readReturnState(): CatalogueUrlState | null {
  try {
    if (sessionStorage.getItem("cs_nav_from_explore") !== "1") return null;
    const raw = sessionStorage.getItem("cs_explore_state");
    if (!raw) return null;
    const s = JSON.parse(raw) as { d?: string | null; s?: string | null; q?: string | null; p?: number };
    return {
      department: s.d ?? null,
      subject: s.s ?? null,
      q: s.q ?? null,
      page: typeof s.p === "number" && s.p > 1 ? s.p : null,
    };
  } catch {
    return null;
  }
}

function readSavedScroll(): number | null {
  try {
    const raw = sessionStorage.getItem("cs_explore_scroll");
    if (raw !== null && Number.isFinite(Number(raw))) return Number(raw);
  } catch {
    // ignore
  }
  return null;
}

/* Landing's hero search hands off via a custom event, but it dispatches the
   moment before this view mounts — so a module-level listener buffers the
   query and the component consumes it on first render (only when the URL has
   no search query of its own). */
let pendingHandoffQuery: string | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("campusshelf:explore-search", (e) => {
    pendingHandoffQuery = String((e as CustomEvent).detail ?? "");
  });
}

export default function Explore() {
  const { navigate, goBack, session, authLoading, syncUrl } = useApp();
  const isStudent = session?.role === "STUDENT";
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginReturnTo, setLoginReturnTo] = useState<string>("/?view=explore");

  const promptLogin = (intendedReturnTo = "/?view=explore") => {
    setLoginReturnTo(intendedReturnTo);
    setLoginOpen(true);
  };

  /* ---------------- filter state ---------------- */
  /* This view is client-rendered only (the SSR pass always shows landing),
     so reading the URL once here is hydration-safe. A pop-initiated mount
     (browser Back / back arrow) restores the sessionStaged catalogue state
     instead — that survives Next.js's URL restoration on history pops. */
  const [init] = useState(() => {
    const viaPop = peekPopNavigation();
    const returned = viaPop ? readReturnState() : null;
    const scrollY = returned ? readSavedScroll() : null;
    return { src: returned ?? readCatalogueUrl(), scrollY, viaPop };
  });
  const urlState = init.src;
  /* scroll offset captured when the student opened the book */
  const scrollTargetRef = useRef<number | null>(init.scrollY);

  /* this mount handled the pop — clear the marker and the staged artifacts */
  useEffect(() => {
    if (!init.viaPop) return;
    clearPopNavigation();
    try {
      sessionStorage.removeItem("cs_nav_from_explore");
      sessionStorage.removeItem("cs_explore_scroll");
    } catch {
      // storage unavailable — ignore
    }
  }, [init.viaPop]);

  const handoffQuery = !urlState.q ? pendingHandoffQuery : null;
  const [query, setQuery] = useState(urlState.q ?? handoffQuery ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(urlState.q ?? handoffQuery ?? "");

  /* ---------------- filter reference data ---------------- */
  const filters = useAsyncData<FiltersResponse>(() => api("catalogue/filters"), []);
  const departmentList = useMemo(() => filters.data?.departments ?? [], [filters.data]);

  /* ---------------- catalogue selection state ---------------- */
  /* departmentId "" = a department code from the URL that still has to be
     resolved against the filter reference data */
  type DeptSelection = { kind: "all" } | { kind: "id"; id: string } | { kind: "url"; code: string };
  type SubjSelection = DeptSelection;
  const [deptSelection, setDeptSelection] = useState<DeptSelection>(
    urlState.department ? { kind: "url", code: urlState.department } : { kind: "all" },
  );
  const [subjSelection, setSubjSelection] = useState<SubjSelection>(
    urlState.subject ? { kind: "url", code: urlState.subject } : { kind: "all" },
  );
  const [page, setPage] = useState(urlState.page ?? 1);

  /* resolve URL codes to record ids during render — no effect needed */
  const departmentId = useMemo((): string => {
    if (deptSelection.kind === "all") return "all";
    if (deptSelection.kind === "id") return deptSelection.id;
    if (!filters.data) return ""; // reference data still loading — hold
    const wanted = deptSelection.code.toLowerCase();
    const match = departmentList.find((d) => d.code.toLowerCase() === wanted);
    return match ? match.id : "all"; // unknown code → default catalogue
  }, [deptSelection, filters.data, departmentList]);

  const subjectList = useMemo(
    () => (departmentId !== "all" && departmentId !== "" ? filters.data?.subjectsByDepartment?.[departmentId] ?? [] : []),
    [filters.data, departmentId],
  );

  const subjectId = useMemo((): string => {
    if (subjSelection.kind === "all") return "all";
    if (subjSelection.kind === "id") return subjSelection.id;
    if (!filters.data || departmentId === "" || departmentId === "all") return "all";
    const wanted = subjSelection.code;
    const match = wanted.startsWith("id:")
      ? subjectList.find((s) => s.id === wanted.slice(3))
      : subjectList.find((s) => (s.code ?? "").toLowerCase() === wanted.toLowerCase());
    return match ? match.id : "all";
  }, [subjSelection, filters.data, departmentId, subjectList]);

  /* consume the buffered hero hand-off once, after first render */
  useEffect(() => {
    pendingHandoffQuery = null;
  }, []);

  /* ---------------- debounce free-text search ---------------- */
  /* the first run (a restored mount) must not clobber the restored page */
  const firstQueryEffect = useRef(true);
  useEffect(() => {
    if (firstQueryEffect.current) {
      firstQueryEffect.current = false;
      return;
    }
    const t = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [query]);

  /* ---------------- keep the URL in sync with the filters ---------------- */
  useEffect(() => {
    if (departmentId === "") return; // still resolving a deep link
    const dept = departmentList.find((d) => d.id === departmentId);
    const subj = subjectList.find((s) => s.id === subjectId);
    const p = buildCatalogueParams({
      department: dept?.code ?? null,
      subject: subj ? (subj.code ? subj.code : `id:${subj.id}`) : null,
      q: debouncedQuery || null,
      page: page > 1 ? page : null,
    });
    p.set("view", "explore");
    const query = p.toString();
    if (window.location.search.replace(/^\?/, "") !== query) {
      syncUrl(query);
    }
  }, [departmentId, subjectId, debouncedQuery, page, departmentList, subjectList, syncUrl]);

  /* ---------------- books query ---------------- */
  const booksReady = departmentId !== ""; // unresolved deep link: hold results
  const booksQuery = useMemo(() => {
    const p = new URLSearchParams();
    if (debouncedQuery) p.set("query", debouncedQuery);
    if (departmentId !== "all" && departmentId !== "") p.set("departmentId", departmentId);
    if (subjectId !== "all") p.set("subjectId", subjectId);
    p.set("sort", CATALOGUE_SORT);
    p.set("page", String(page));
    p.set("perPage", String(CATALOGUE_PER_PAGE));
    return p.toString();
  }, [debouncedQuery, departmentId, subjectId, page]);

  const books = useAsyncData<BooksResponse>(
    () =>
      !session || authLoading || !booksReady
        ? Promise.resolve({ items: [], total: 0, page: 1, perPage: CATALOGUE_PER_PAGE, totalPages: 1 })
        : api(`books?${booksQuery}`),
    [booksQuery, booksReady, session?.id, authLoading],
  );

  /* ---------------- restore scroll position after returning from a book ---------------- */
  useEffect(() => {
    if (scrollTargetRef.current === null) return;
    /* wait until the restored department has resolved AND results are on
       screen, so the saved offset matches the restored list; the delayed
       re-applies defend against late scroll resets from the framework's
       own popstate handling */
    if (departmentId === "") return;
    if (!books.loading && books.data) {
      const y = scrollTargetRef.current;
      scrollTargetRef.current = null;
      const apply = () => window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
      apply();
      const t1 = setTimeout(apply, 350);
      const t2 = setTimeout(apply, 900);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
  }, [books.loading, books.data, departmentId, subjectId]);

  /* ---------------- student wishlist ---------------- */
  const saved = useAsyncData<SavedResponse>(
    () => (isStudent ? api("saved-books") : Promise.resolve({ items: [] })),
    [isStudent, session?.id],
  );
  const savedIds = useMemo(
    () => new Set((saved.data?.items ?? []).map((item) => item.book.id)),
    [saved.data],
  );

  const toggleSave = async (bookId: string) => {
    const ok = await runMutation(
      () => api("saved-books", { method: "POST", json: { bookId } }),
    );
    if (ok) saved.refetch();
  };

  /* ---------------- helpers ---------------- */
  const searchNow = () => {
    if (!session) {
      promptLogin("/?view=explore");
      return;
    }
    setDebouncedQuery(query.trim());
    setPage(1);
  };

  const resetPage = (apply: () => void) => {
    apply();
    setPage(1);
  };

  const goToPage = (n: number) => {
    if (!session) {
      promptLogin(`/?view=explore&page=${n}`);
      return;
    }
    setPage(n);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const clearFilters = () => {
    if (!session) {
      promptLogin("/?view=explore");
      return;
    }
    setQuery("");
    setDebouncedQuery("");
    setDeptSelection({ kind: "all" });
    setSubjSelection({ kind: "all" });
    setPage(1);
  };

  /* open a book — mirror the full return state to sessionStorage, then push
     a history entry so the browser Back button also comes back here */
  const openBook = (bookId: string) => {
    if (!session) {
      promptLogin(`/?view=book&id=${encodeURIComponent(bookId)}`);
      return;
    }
    const dept = departmentList.find((d) => d.id === departmentId);
    const subj = subjectList.find((s) => s.id === subjectId);
    const returnState = {
      department: dept?.code ?? null,
      subject: subj ? (subj.code ? subj.code : `id:${subj.id}`) : null,
      q: debouncedQuery || null,
      page: page > 1 ? page : null,
    };
    try {
      sessionStorage.setItem("cs_explore_scroll", String(window.scrollY));
      sessionStorage.setItem("cs_explore_state", JSON.stringify({
        d: returnState.department,
        s: returnState.subject,
        q: returnState.q,
        p: returnState.page,
      }));
      sessionStorage.setItem("cs_nav_from_explore", "1");
    } catch {
      // storage unavailable — restoration degrades to the URL params
    }
    const p = buildCatalogueParams(returnState);
    p.set("view", "book");
    p.set("id", bookId);
    navigate({ name: "book", bookId }, { url: p.toString(), mode: "push" });
  };

  const totalPages = books.data?.totalPages ?? 1;
  const currentPage = books.data?.page ?? page;
  const total = books.data?.total ?? 0;
  const hasActiveFilters =
    debouncedQuery !== "" || departmentId !== "all" || subjectId !== "all";

  /* numbered pagination — 1..totalPages */
  const pageNumbers = useMemo(
    () => Array.from({ length: totalPages }, (_, i) => i + 1),
    [totalPages],
  );

  /* ---------------- result card ---------------- */
  const renderSkeletons = () => (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="card-teal rounded-xl p-3" aria-hidden="true">
          <div className="aspect-[3/4] w-full animate-pulse rounded-lg bg-teal-tint/70" />
          <div className="mt-2 h-4 w-4/5 animate-pulse rounded bg-teal-tint/70" />
          <div className="mt-1 h-3 w-2/3 animate-pulse rounded bg-teal-tint/70" />
          <div className="mt-2 h-5 w-24 animate-pulse rounded-full bg-teal-tint/70" />
        </div>
      ))}
    </div>
  );

  return (
    <div className="bg-mist">
      {/* ---------------- shared page header ---------------- */}
      <PageHeader
        title="Explore Books"
        subtitle="Department-wise college catalogue"
        onBack={() => goBack({ name: "landing" })}
      />

      {/* ---------------- search + catalogue filters ---------------- */}
      <section className="mx-auto max-w-7xl px-4 pt-6 sm:px-6" aria-label="Book catalogue search and filters">
          {/* search — title, author, subject name, subject code or ISBN */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
              <Input
                value={query}
                onChange={(e) => {
                  if (!session) {
                    promptLogin("/?view=explore");
                    return;
                  }
                  setQuery(e.target.value);
                }}
                onKeyDown={(e) => e.key === "Enter" && searchNow()}
                placeholder="Search by title, author, subject or ISBN…"
                className="h-12 rounded-xl border-teal-deep/15 bg-panel pl-10 text-ink"
                aria-label="Search books by title, author, subject or ISBN"
              />
            </div>
            <Button
              size="lg"
              className="h-12 rounded-xl bg-teal-action font-medium text-white hover:bg-teal-action-dark"
              onClick={searchNow}
              aria-label="Run search"
            >
              <Search className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Search</span>
            </Button>
          </div>

          {/* the two catalogue filters — Department, then a Subject list that follows it */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="filter-dept" className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
                Department
              </Label>
              <Select
                value={departmentId || undefined}
                onValueChange={(v) => {
                  if (!session) {
                    const dept = departmentList.find((d) => d.id === v);
                    const p = new URLSearchParams({ view: "explore" });
                    if (dept?.code) p.set("department", dept.code);
                    promptLogin(`/?${p.toString()}`);
                    return;
                  }
                  resetPage(() => { setDeptSelection({ kind: "id", id: v }); setSubjSelection({ kind: "all" }); });
                }}
              >
                <SelectTrigger id="filter-dept" className="h-11 w-full border-teal-deep/15 bg-panel" aria-label="Filter by department">
                  <SelectValue placeholder="All departments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All departments — full catalogue</SelectItem>
                  {departmentList.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="filter-subj" className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
                Subject
              </Label>
              <Select
                value={subjectId}
                onValueChange={(v) => {
                  if (!session) {
                    promptLogin("/?view=explore");
                    return;
                  }
                  resetPage(() => setSubjSelection({ kind: "id", id: v }));
                }}
                disabled={departmentId === "all" || departmentId === "" || subjectList.length === 0}
              >
                <SelectTrigger id="filter-subj" className="h-11 w-full border-teal-deep/15 bg-panel" aria-label="Filter by subject">
                  <SelectValue
                    placeholder={
                      departmentId === "all" || departmentId === ""
                        ? "Pick a department first"
                        : subjectList.length === 0
                          ? "No subject books in this department yet"
                          : "All subjects"
                    }
                  />
                </SelectTrigger>
                <SelectContent className="max-h-80" aria-label="Subjects for the selected department">
                  <SelectItem value="all">All subjects</SelectItem>
                  {subjectList.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.code ? `${s.code} — ${s.name}` : `${s.name} — code not published`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              variant="outline"
              className="h-11 border-teal-action/40 font-medium text-teal-action hover:bg-teal-tint disabled:opacity-50 lg:w-fit"
              onClick={clearFilters}
              disabled={!hasActiveFilters || books.loading}
              aria-label="Clear department, subject and search filters"
            >
              Clear Filters
            </Button>
          </div>
      </section>

      {/* ---------------- results ---------------- */}
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <section aria-label="Search results">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-ink" aria-live="polite">
                {books.loading && !books.data
                  ? "Searching the shelves…"
                  : books.error
                    ? "Unable to load results"
                    : `${total} book${total === 1 ? "" : "s"} found`}
                {debouncedQuery ? (
                  <span className="text-ink-soft">
                    {" "}for “<span className="font-medium text-teal-deep">{debouncedQuery}</span>”
                  </span>
                ) : null}
              </p>
            </div>
          </div>

          <div className="mt-4">
            {!authLoading && !session ? (
              <EmptyState
                icon={<SearchX className="h-6 w-6" />}
                title="Sign in to explore the library catalogue"
                hint="Select a department or subject filter above, or log in to browse books, check availability, and read online."
                action={
                  <Button
                    type="button"
                    className="bg-teal-action font-medium text-white hover:bg-teal-action-dark"
                    onClick={() => promptLogin("/?view=explore")}
                  >
                    Login to Explore Books
                  </Button>
                }
              />
            ) : (books.loading && !books.data) || authLoading ? (
              renderSkeletons()
            ) : books.error ? (
              <ErrorBox message={books.error} onRetry={() => void books.reload()} />
            ) : (books.data?.items.length ?? 0) === 0 ? (
              <EmptyState
                icon={<SearchX className="h-6 w-6" />}
                title="No books match your search"
                hint="Try a different title, author, subject or ISBN — or clear the department and subject filters."
                action={
                  <Button variant="outline" className="border-teal-action/40 text-teal-action hover:bg-teal-tint" onClick={clearFilters}>
                    Clear Filters
                  </Button>
                }
              />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                  {(books.data?.items ?? []).map((b) => (
                    <article key={b.id} className="card-teal relative flex flex-col rounded-xl p-3">
                      <button
                        className="block w-full text-left"
                        onClick={() => openBook(b.id)}
                        aria-label={`Open details for ${b.title}`}
                      >
                        <BookCover book={b} className="aspect-[3/4] w-full rounded-lg" />
                        <p className="mt-2.5 line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug text-ink">
                          {b.title}
                        </p>
                        <p className="line-clamp-1 text-xs text-ink-soft">{b.author}</p>
                      </button>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {b.category ? (
                          <Badge variant="outline" className="border-teal-deep/20 bg-aqua text-[10px] font-medium text-teal-deep">
                            {b.category.name}
                          </Badge>
                        ) : null}
                        {b.subject ? (
                          b.subject.code ? (
                            <Badge variant="outline" className="border-teal-action/30 bg-teal-tint text-[10px] font-semibold text-teal-deep">
                              {b.subject.code}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="border-coral/40 bg-coral-tint text-[10px] font-medium text-coral-deep">
                              Code not published
                            </Badge>
                          )
                        ) : null}
                      </div>

                      {b.shelfLocation ? (
                        <p className="mt-1.5 flex items-center gap-1 text-[11px] text-ink-soft">
                          <MapPin className="h-3 w-3 shrink-0 text-teal-action" /> Shelf {b.shelfLocation}
                        </p>
                      ) : null}

                      <div className="mt-auto pt-2">
                        <AvailabilityBadge available={b.availableCopies} total={b.totalCopies} />
                        <div className="mt-1.5">
                          <PreviewAccessBadge
                            previewStatus={b.previewStatus}
                            digitalStatus={b.digitalStatus}
                          />
                        </div>
                      </div>
                      {isStudent ? (
                        <div className="absolute right-4 top-4">
                          <BookmarkButton
                            saved={savedIds.has(b.id)}
                            onClick={() => void toggleSave(b.id)}
                            className="h-8 w-8 bg-panel/90 shadow-sm backdrop-blur"
                          />
                        </div>
                      ) : null}
                    </article>
                  ))}
                </div>

                {/* numbered pagination — pages 1..totalPages */}
                {totalPages > 1 ? (
                  <nav
                    className="mt-8 flex flex-wrap items-center justify-center gap-2"
                    aria-label="Catalogue pagination"
                  >
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 border-teal-action/40 text-teal-action hover:bg-teal-tint"
                      disabled={currentPage <= 1 || books.loading}
                      onClick={() => goToPage(Math.max(1, currentPage - 1))}
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    {pageNumbers.map((n) => (
                      <Button
                        key={n}
                        variant={n === currentPage ? "default" : "outline"}
                        size="sm"
                        className={
                          n === currentPage
                            ? "h-9 min-w-9 bg-teal-action px-3 font-semibold text-white hover:bg-teal-action-dark"
                            : "h-9 min-w-9 border-teal-action/40 px-3 font-medium text-teal-action hover:bg-teal-tint"
                        }
                        aria-current={n === currentPage ? "page" : undefined}
                        aria-label={`Go to page ${n}`}
                        disabled={books.loading}
                        onClick={() => goToPage(n)}
                      >
                        {n}
                      </Button>
                    ))}
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 border-teal-action/40 text-teal-action hover:bg-teal-tint"
                      disabled={currentPage >= totalPages || books.loading}
                      onClick={() => goToPage(currentPage + 1)}
                      aria-label="Next page"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </nav>
                ) : null}
              </>
            )}
          </div>
        </section>
      </div>

      <LoginRequiredDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        returnTo={loginReturnTo}
      />
    </div>
  );
}


