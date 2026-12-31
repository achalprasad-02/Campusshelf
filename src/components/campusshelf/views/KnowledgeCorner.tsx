"use client";

import { useMemo, useState } from "react";
import {
  Bookmark, CalendarDays, ChevronDown, ExternalLink, Info, Newspaper, Search, Sparkles, X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import {
  EmptyState, ErrorBox, PageHeader, api, fmtDateTime, runMutation, useAsyncData,
} from "../ui";
import { useApp } from "../context";

export type KnowledgeArticle = {
  id: string;
  title: string;
  summary: string;
  category: string;
  sourceName: string;
  sourceUrl: string;
  imageUrl?: string | null;
  publishedAt: string;
  isBriefing: boolean;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
};

type KnowledgeResponse = {
  items: KnowledgeArticle[];
  savedIds: string[];
  categories: string[];
  newsApiConfigured: boolean;
  isDev: boolean;
  lastUpdatedAt: string | null;
  lastAttemptAt?: string | null;
  lastStatus?: string | null;
  lastError?: string | null;
  lastFetchedCount?: number | null;
  nextScheduledAt?: string | null;
};

const CATEGORIES = [
  "ALL",
  "National",
  "International",
  "Science & Technology",
  "Education",
  "Environment & Innovation",
] as const;

const BRIEFING_ORDER = [
  "National",
  "International",
  "Science & Technology",
  "Education",
  "Environment & Innovation",
] as const;

// Archive start date: 8 December 2026 (Asia/Kolkata)
const MIN_ARCHIVE_KEY = "2026-12-08";

function toIstDateKey(input: Date | string): string {
  const d = typeof input === "string" ? new Date(input) : input;
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function formatIstDisplayDate(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00+05:30`);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}

function dateFromIstKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export default function KnowledgeCorner() {
  const { goBack, session, navigate } = useApp();
  const [category, setCategory] = useState<string>("ALL");
  const [query, setQuery] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);

  const todayIstKey = useMemo(() => toIstDateKey(new Date()), []);
  // Default selected date to today (or null until user picks, which uses today / latest available)
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => dateFromIstKey(toIstDateKey(new Date())));

  const { data, loading, error, reload, refetch } = useAsyncData<KnowledgeResponse>(
    () => api("knowledge-articles"),
    [],
  );

  const savedSet = useMemo(() => new Set(data?.savedIds ?? []), [data?.savedIds]);
  const allItems = useMemo(() => data?.items ?? [], [data?.items]);

  // Available dates that have at least one verified article (for calendar indicators)
  const availableDateKeys = useMemo(() => {
    const s = new Set<string>();
    for (const a of allItems) s.add(toIstDateKey(a.publishedAt));
    return s;
  }, [allItems]);

  // Active date: user-selected date, or today in Asia/Kolkata (falling back to latest article date if today has none yet)
  const activeDateKey = useMemo(() => {
    if (selectedDateKey) return selectedDateKey;
    if (availableDateKeys.has(todayIstKey)) return todayIstKey;
    if (allItems.length > 0) return toIstDateKey(allItems[0].publishedAt);
    return todayIstKey;
  }, [selectedDateKey, availableDateKeys, todayIstKey, allItems]);

  const isViewingToday = activeDateKey === todayIstKey;

  // Articles for the selected date (Asia/Kolkata)
  const dayItems = useMemo(
    () => allItems.filter((a) => toIstDateKey(a.publishedAt) === activeDateKey),
    [allItems, activeDateKey],
  );

  // Today's Briefing: 5–6 distinct stories prioritizing 1 per category, permanently visible above category feed
  const briefingItems = useMemo(() => {
    const picked: KnowledgeArticle[] = [];
    const usedIds = new Set<string>();

    for (const cat of BRIEFING_ORDER) {
      const candidate =
        dayItems.find((a) => a.category === cat && a.isBriefing && !usedIds.has(a.id)) ??
        dayItems.find((a) => a.category === cat && !usedIds.has(a.id));
      if (candidate) {
        picked.push(candidate);
        usedIds.add(candidate.id);
      }
    }

    // Optional 6th distinct important story if available
    if (picked.length < 6) {
      const extra =
        dayItems.find((a) => a.isBriefing && !usedIds.has(a.id)) ??
        dayItems.find((a) => !usedIds.has(a.id));
      if (extra) {
        picked.push(extra);
        usedIds.add(extra.id);
      }
    }

    return picked;
  }, [dayItems]);

  const briefingIds = useMemo(() => new Set(briefingItems.map((b) => b.id)), [briefingItems]);
  const featuredStory = briefingItems[0] ?? null;
  const secondaryBriefings = briefingItems.slice(1, 6);

  // Category feed below Briefing: exclude articles already shown in Today's Briefing (unless searching/savedOnly)
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const baseList = savedOnly ? allItems : dayItems;
    return baseList.filter((a) => {
      if (!savedOnly && !q && briefingIds.has(a.id)) return false;
      if (category !== "ALL" && a.category !== category) return false;
      if (savedOnly && !savedSet.has(a.id)) return false;
      if (q) {
        const hay = `${a.title} ${a.summary} ${a.sourceName} ${a.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, dayItems, briefingIds, category, savedOnly, query, savedSet]);

  const toggleSave = async (articleId: string) => {
    if (!session) {
      toast.info("Please sign in to save articles for later.");
      navigate({ name: "auth", mode: "login" });
      return;
    }
    const res = await runMutation(
      () => api<{ saved: boolean }>("saved-knowledge-articles", { method: "POST", json: { articleId } }),
      savedSet.has(articleId) ? "Removed from saved articles" : "Saved for later",
    );
    if (res) void refetch();
  };

  const selectedCalendarDate = useMemo(() => dateFromIstKey(activeDateKey), [activeDateKey]);
  const todayCalendarDate = useMemo(() => dateFromIstKey(todayIstKey), [todayIstKey]);
  const hasAnyDateArticles = dayItems.length > 0;

  return (
    <section className="min-h-[calc(100vh-4.25rem)] bg-mist" aria-label="News & Insights">
      <PageHeader title="News & Insights" onBack={() => goBack({ name: "landing" })} />

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Top Bar: Heading + Interactive Calendar + Sync Timestamp */}
        <div className="rounded-2xl border border-teal-deep/10 bg-panel p-5 shadow-teal-soft">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-coral-deep">
                <span className="ornament-coral" aria-hidden="true" />{" "}
                {isViewingToday ? "Today's Briefing" : `Archive · ${formatIstDisplayDate(activeDateKey)}`}
              </p>
              <h2 className="mt-1 font-display text-xl font-bold text-ink sm:text-2xl">
                Academic Knowledge &amp; Current Affairs
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 sm:flex-col sm:items-end sm:gap-1.5">
              <Popover
                open={calendarOpen}
                onOpenChange={(nextOpen) => {
                  if (nextOpen) setCalendarMonth(selectedCalendarDate);
                  setCalendarOpen(nextOpen);
                }}
              >
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 gap-1.5 rounded-full border-teal-action/35 bg-aqua px-3.5 text-xs font-semibold text-ink hover:bg-teal-tint"
                    aria-label="Select news date from calendar"
                  >
                    <CalendarDays className="h-3.5 w-3.5 text-teal-action" />
                    <span>{formatIstDisplayDate(activeDateKey)}</span>
                    <ChevronDown className="h-3.5 w-3.5 text-ink-soft" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-auto p-2">
                  <Calendar
                    mode="single"
                    selected={selectedCalendarDate}
                    month={calendarMonth}
                    onMonthChange={setCalendarMonth}
                    today={todayCalendarDate}
                    captionLayout="dropdown"
                    startMonth={new Date(2025, 0, 1)}
                    endMonth={new Date(todayCalendarDate.getFullYear() + 1, 11, 31)}
                    modifiers={{
                      hasNews: (date) => availableDateKeys.has(toIstDateKey(date)),
                    }}
                    modifiersClassNames={{
                      hasNews: "font-bold underline decoration-teal-action decoration-2 underline-offset-4",
                    }}
                    onSelect={(date) => {
                      if (!date) return;
                      setSelectedDateKey(toIstDateKey(date));
                      setCalendarMonth(date);
                      setCalendarOpen(false);
                    }}
                  />
                  <div className="flex items-center justify-between gap-2 border-t px-1 pt-2">
                    <span className="text-[11px] text-muted-foreground">Underlined = news available</span>
                    {activeDateKey !== todayIstKey ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-teal-action hover:bg-teal-tint"
                        onClick={() => {
                          setSelectedDateKey(todayIstKey);
                          setCalendarMonth(todayCalendarDate);
                          setCalendarOpen(false);
                        }}
                      >
                        Today
                      </Button>
                    ) : null}
                  </div>
                </PopoverContent>
              </Popover>

              <span className="text-[11px] text-muted-foreground">
                {data?.lastUpdatedAt
                  ? `Last updated: ${fmtDateTime(data.lastUpdatedAt)}`
                  : "Daily scheduled sync: 6:00 AM IST"}
              </span>
            </div>
          </div>

          {data ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-teal-deep/10 pt-2.5 text-[11px] text-ink-soft">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  <strong>Last successful update:</strong>{" "}
                  {data.lastUpdatedAt ? fmtDateTime(data.lastUpdatedAt) : "Not yet recorded"}
                </span>
                <span>
                  <strong>Next scheduled update:</strong>{" "}
                  {data.nextScheduledAt ? fmtDateTime(data.nextScheduledAt) : "6:00 AM IST daily"}
                </span>
                {typeof data.lastFetchedCount === "number" ? (
                  <span>
                    <strong>Last run fetched:</strong> {data.lastFetchedCount} new{" "}
                    {data.lastFetchedCount === 1 ? "article" : "articles"}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5">
                {data.lastStatus === "SUCCESS" ? (
                  <Badge variant="outline" className="border-sage/40 bg-sage/10 px-2 py-0 text-[10px] font-medium text-sage">
                    Sync succeeded
                  </Badge>
                ) : data.lastStatus === "PARTIAL" ? (
                  <Badge variant="outline" className="border-gold/50 bg-gold/10 px-2 py-0 text-[10px] font-medium text-gold-deep" title={data.lastError ?? undefined}>
                    Partial sync
                  </Badge>
                ) : data.lastStatus === "FAILED" || data.lastStatus === "UNCONFIGURED" ? (
                  <Badge variant="outline" className="border-coral/50 bg-coral-tint px-2 py-0 text-[10px] font-medium text-coral-deep" title={data.lastError ?? undefined}>
                    Last sync failed
                  </Badge>
                ) : null}
              </div>
            </div>
          ) : null}

          {data && data.isDev && !data.newsApiConfigured ? (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-teal-action/30 bg-aqua/70 px-3.5 py-2.5 text-xs text-ink">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-action" />
              <span>
                <strong>Development notice:</strong> Set <code className="rounded bg-panel px-1 py-0.5 font-mono">GNEWS_API_KEY</code> in your server environment to enable automatic daily GNews updates.
              </span>
            </div>
          ) : null}
        </div>

        {/* Permanently Visible Today's Briefing (or Date-specific Briefing when viewing archive date) */}
        {featuredStory && !savedOnly && !query.trim() ? (
          <section aria-labelledby="briefing-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-coral-deep" />
                <h3 id="briefing-heading" className="font-display text-lg font-bold text-ink">
                  {isViewingToday
                    ? "Today's Briefing"
                    : !selectedDateKey
                      ? `Latest Eligible Briefing (${formatIstDisplayDate(activeDateKey)})`
                      : `Briefing for ${formatIstDisplayDate(activeDateKey)}`}
                </h3>
              </div>
              <span className="text-xs text-ink-soft">
                {briefingItems.length} top {briefingItems.length === 1 ? "story" : "stories"} across categories
              </span>
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              {/* Featured Story */}
              <article className="flex flex-col justify-between overflow-hidden rounded-2xl border border-teal-action/25 bg-panel shadow-teal-soft lg:col-span-6">
                {featuredStory.imageUrl ? (
                  <div className="aspect-[16/9] w-full overflow-hidden bg-mist">
                    <img
                      src={featuredStory.imageUrl}
                      alt={featuredStory.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : null}
                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="outline" className="border-teal-action/30 bg-teal-tint text-[11px] font-medium text-teal-deep">
                        Featured · {featuredStory.category}
                      </Badge>
                      <span className="text-xs font-medium text-ink-soft">{featuredStory.sourceName}</span>
                    </div>
                    <h4 className="mt-2.5 font-display text-xl font-bold leading-snug text-ink">
                      {featuredStory.title}
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-ink-soft">{featuredStory.summary}</p>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-teal-deep/10 pt-3 text-xs text-ink-soft">
                    <span>Published: {fmtDateTime(featuredStory.publishedAt)}</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => toggleSave(featuredStory.id)}
                        className="inline-flex items-center gap-1 font-medium text-ink-soft hover:text-coral-deep"
                      >
                        <Bookmark className={`h-3.5 w-3.5 ${savedSet.has(featuredStory.id) ? "fill-current text-coral-deep" : ""}`} />
                        {savedSet.has(featuredStory.id) ? "Saved" : "Save"}
                      </button>
                      <a
                        href={featuredStory.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-teal-action hover:text-teal-action-dark"
                      >
                        Read More <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              </article>

              {/* Secondary Briefing Headlines */}
              {secondaryBriefings.length > 0 ? (
                <div className="grid gap-3 lg:col-span-6">
                  {secondaryBriefings.map((item) => (
                    <article key={item.id} className="flex flex-col justify-between rounded-xl border border-teal-deep/10 bg-panel p-4 shadow-teal-soft">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="outline" className="border-teal-action/30 bg-teal-tint text-[10px] text-teal-deep">
                            {item.category}
                          </Badge>
                          <span className="text-[11px] font-medium text-ink-soft">{item.sourceName}</span>
                        </div>
                        <h4 className="mt-1.5 font-display text-sm font-bold leading-snug text-ink">{item.title}</h4>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-soft">{item.summary}</p>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-teal-deep/10 pt-2 text-[11px] text-ink-soft">
                        <span>{fmtDateTime(item.publishedAt)}</span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => toggleSave(item.id)}
                            className="inline-flex items-center gap-1 font-medium text-ink-soft hover:text-coral-deep"
                          >
                            <Bookmark className={`h-3 w-3 ${savedSet.has(item.id) ? "fill-current text-coral-deep" : ""}`} />
                            {savedSet.has(item.id) ? "Saved" : "Save"}
                          </button>
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-teal-action hover:text-teal-action-dark"
                          >
                            Read More <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* Search & Category Filters (filters the feed below Today's Briefing) */}
        <div className="space-y-3 rounded-2xl border border-teal-deep/10 bg-panel p-4 shadow-teal-soft">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search articles by title, summary, or publisher…"
                className="pl-9 pr-9"
                aria-label="Search News & Insights articles"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-ink"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            <Button
              type="button"
              variant={savedOnly ? "default" : "outline"}
              className={savedOnly ? "bg-teal-action text-white hover:bg-teal-action-dark" : "border-teal-deep/15"}
              onClick={() => {
                if (!session && !savedOnly) {
                  toast.info("Sign in to view your saved articles.");
                  navigate({ name: "auth", mode: "login" });
                  return;
                }
                setSavedOnly((s) => !s);
              }}
            >
              <Bookmark className="mr-1.5 h-4 w-4" />
              Saved for Later ({data?.savedIds?.length ?? 0})
            </Button>
          </div>

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="News & Insights categories">
            {CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(cat)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border-teal-action bg-teal-action text-white"
                      : "border-teal-deep/15 bg-mist/60 text-ink-soft hover:border-teal-action/40 hover:text-ink"
                  }`}
                >
                  {cat === "ALL" ? "All Categories" : cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Category Feed Below Today's Briefing */}
        {loading && !data ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-56 rounded-2xl border-0" />
            ))}
          </div>
        ) : error ? (
          <ErrorBox message={error} onRetry={reload} />
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-teal-deep/10 bg-panel p-8 shadow-teal-soft">
            <EmptyState
              icon={<Newspaper className="h-7 w-7 text-teal-action" />}
              title={
                allItems.length === 0
                  ? "No news articles available yet"
                  : !hasAnyDateArticles && !savedOnly
                    ? `No articles archived for ${formatIstDisplayDate(activeDateKey)}`
                    : savedOnly
                      ? "No saved articles yet"
                      : "No additional articles in this category"
              }
              hint={
                allItems.length === 0
                  ? "Daily briefings are fetched automatically from verified publishers starting 8 December 2026."
                  : !hasAnyDateArticles && !savedOnly
                    ? activeDateKey < MIN_ARCHIVE_KEY
                      ? "The News & Insights archive starts on 8 December 2026. Select a highlighted date or return to today's news."
                      : "No articles are archived for this date yet. Select a highlighted date from the calendar or return to today's news."
                    : savedOnly
                      ? "Bookmark any article to save it here for later reading."
                      : "Today's top story for this view is featured in the briefing above, or try another category."
              }
              action={
                selectedDateKey && !hasAnyDateArticles ? (
                  <Button
                    variant="outline"
                    onClick={() => setSelectedDateKey(todayIstKey)}
                  >
                    Return to today&apos;s news
                  </Button>
                ) : query || category !== "ALL" || savedOnly ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      setCategory("ALL");
                      setSavedOnly(false);
                    }}
                  >
                    Reset filters
                  </Button>
                ) : null
              }
            />
          </div>
        ) : (
          <div className="space-y-3">
            <h3 className="font-display text-base font-bold text-ink">
              {savedOnly
                ? "Saved Articles"
                : category === "ALL"
                  ? "More Stories"
                  : `${category} Stories`}
            </h3>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((article) => {
                const isSaved = savedSet.has(article.id);
                return (
                  <article
                    key={article.id}
                    className="flex flex-col justify-between overflow-hidden rounded-2xl border border-teal-deep/10 bg-panel shadow-teal-soft transition hover:shadow-teal-lift"
                  >
                    <div>
                      {article.imageUrl ? (
                        <div className="aspect-[16/9] w-full overflow-hidden bg-mist">
                          <img
                            src={article.imageUrl}
                            alt={article.title}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : null}
                      <div className="p-5 pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge variant="outline" className="border-teal-action/30 bg-teal-tint text-[11px] font-medium text-teal-deep">
                            {article.category}
                          </Badge>
                          <button
                            type="button"
                            onClick={() => toggleSave(article.id)}
                            aria-label={isSaved ? "Remove bookmark" : "Save for later"}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                              isSaved
                                ? "bg-coral-tint text-coral-deep"
                                : "text-ink-soft hover:bg-mist hover:text-ink"
                            }`}
                          >
                            <Bookmark className={`h-3.5 w-3.5 ${isSaved ? "fill-current" : ""}`} />
                            {isSaved ? "Saved" : "Save"}
                          </button>
                        </div>

                        <h3 className="mt-3 font-display text-lg font-bold leading-snug text-ink">
                          {article.title}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                          {article.summary}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 space-y-1.5 border-t border-teal-deep/10 p-5 pt-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-ink">{article.sourceName}</span>
                        <a
                          href={article.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-teal-action hover:text-teal-action-dark"
                        >
                          Read More <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Published: {fmtDateTime(article.publishedAt)}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
