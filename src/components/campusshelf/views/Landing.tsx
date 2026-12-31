"use client";

import {
  ArrowRight, CheckCircle2,
  Search, Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BookCover, SectionTitle, AvailabilityBadge, api, useAsyncData, type BookSummary } from "../ui";
import { useApp } from "../context";
import { useState } from "react";

type Overview = {
  demoNotice: string;
  stats: { bookCount: number; copyCount: number; resourceCount: number; deptCount: number; studentCount: number; projectCount: number; paperCount: number };
  departments: { id: string; code: string; name: string; bookCount: number; subjectCount: number }[];
  categories: { id: string; name: string; bookCount: number }[];
  featuredBooks: BookSummary[];
};

export default function Landing() {
  const { navigate } = useApp();
  const [query, setQuery] = useState("");
  const { data, loading } = useAsyncData<Overview>(() => api("public/overview"), []);

  const doSearch = () => {
    navigate({ name: "explore" });
    window.dispatchEvent(new CustomEvent("campusshelf:explore-search", { detail: query }));
  };

  const featured = (data?.featuredBooks ?? []).slice(0, 8);

  return (
    <div className="bg-mist">
      {/* ================= Hero — deep teal ================= */}
      <section className="hero-teal relative overflow-hidden" aria-label="Welcome">
        <div className="hero-grid-teal absolute inset-0" aria-hidden="true" />
        <div className="pointer-events-none absolute -left-24 -bottom-32 h-80 w-80 rounded-full bg-teal-action/20 blur-3xl" aria-hidden="true" />

        <div className="relative mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:py-24">
          <div className="fade-in-up flex flex-col justify-center">
            <h1 className="font-display text-[2.6rem] font-bold leading-[1.08] text-mist sm:text-6xl lg:text-[3.7rem]">
              Your Campus Library,{" "}
              <span className="text-coral-gradient">Connected.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-mist/75 sm:text-lg">
              Find a book. Discover a subject. Access learning materials. Read approved resources.
              Track your borrowing — everything in one connected academic library.
            </p>

            {/* search */}
            <div className="glass-teal mt-8 flex max-w-xl flex-col gap-2.5 rounded-2xl p-2.5 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && doSearch()}
                  placeholder="Search books & resources by title, author, ISBN or subject code…"
                  className="h-11 rounded-xl border-white/40 bg-white/90 pl-9 text-ink placeholder:text-ink-soft/70 focus-visible:ring-teal-action"
                  aria-label="Search the library"
                />
              </div>
              <Button
                size="lg"
                className="h-11 rounded-xl bg-teal-action font-semibold text-white shadow-[0_6px_18px_-6px_rgba(0,0,0,0.55)] ring-1 ring-white/15 transition hover:bg-teal-action-dark active:scale-[0.98]"
                onClick={doSearch}
              >
                Explore Books
              </Button>
            </div>

          </div>

          {/* subtle academic bookshelf visual — colourful book spines */}
          <div className="relative hidden lg:block" aria-hidden="true">
            <div className="absolute inset-x-4 bottom-10 top-2 rounded-2xl border border-white/10 bg-teal-dark/80 p-5 shadow-teal-lift backdrop-blur-md">
              <div className="flex h-full gap-2.5">
                {[0, 1, 2, 3, 4].map((row) => (
                  <div key={row} className="flex flex-1 flex-col justify-end gap-1.5 rounded-md bg-teal-mid/60 p-1.5">
                    {Array.from({ length: 5 - (row % 2) }).map((_, i) => {
                      const cover = (row * 3 + i) % 8;
                      const h = 68 + ((row * 7 + i * 13) % 22);
                      return (
                        <div
                          key={i}
                          className={`shelf-book shelf-book-${cover} transition-transform duration-300`}
                          style={{ height: `${h}%` }}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
              <div className="absolute inset-x-5 bottom-0 h-1.5 rounded-t-sm bg-gradient-to-r from-coral/20 via-coral/60 to-coral/20" />
            </div>

            {/* floating featured-book card */}
            {featured[0] ? (
              <div className="float-slow absolute -left-2 top-10 flex w-44 gap-2.5 rounded-xl border border-teal-deep/10 bg-panel p-2.5 shadow-teal-lift">
                <BookCover book={featured[0]} className="aspect-[3/4] w-12 shrink-0" />
                <div className="min-w-0 py-0.5">
                  <p className="line-clamp-2 font-display text-[11px] font-semibold leading-tight text-ink">
                    {featured[0].title}
                  </p>
                  <p className="mt-1 line-clamp-1 text-[9px] text-ink-soft">{featured[0].author}</p>
                  <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-teal-action/15 px-1.5 py-0.5 text-[8.5px] font-semibold text-teal-action">
                    <CheckCircle2 className="h-2 w-2" /> On the shelf
                  </span>
                </div>
              </div>
            ) : null}

            {/* floating due-date chip */}
            <div className="float-slower absolute bottom-24 right-2 flex items-center gap-2.5 rounded-xl border border-teal-deep/10 bg-panel px-3.5 py-2.5 shadow-teal-lift">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-coral-tint">
                <Clock className="h-4 w-4 text-coral-deep" />
              </span>
              <div>
                <p className="text-[11px] font-semibold text-ink">Due-date reminders</p>
                <p className="text-[9.5px] text-ink-soft">Renew eligible books in one click</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= Popular on the Shelf — pale aqua ================= */}
      <section className="aqua-band" aria-label="Popular on the Shelf">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionTitle
              kicker="Featured collection"
              title="Popular on the Shelf"
              description="A small featured selection from the catalogue — genuine editions, with live availability."
            />
            <Button
              variant="outline"
              className="border-teal-action/40 bg-panel/60 text-ink shadow-teal-soft transition hover:border-teal-action hover:text-teal-action"
              onClick={() => navigate({ name: "explore" })}
            >
              View full catalogue <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-8">
            {loading && !data
              ? Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="rounded-xl border border-teal-deep/10 bg-panel p-3">
                    <div className="aspect-[3/4] w-full animate-pulse rounded-lg bg-teal-tint/70" />
                    <div className="mt-2.5 h-4 w-4/5 animate-pulse rounded bg-teal-tint/70" />
                    <div className="mt-1.5 h-3 w-3/5 animate-pulse rounded bg-teal-tint/70" />
                  </div>
                ))
              : featured.map((b, i) => (
                  <button
                    key={b.id}
                    className={`card-teal group rounded-xl p-3 text-left fade-in-up stagger-${Math.min(i + 1, 5)}`}
                    onClick={() => navigate({ name: "book", bookId: b.id })}
                    aria-label={`Open ${b.title}`}
                  >
                    <BookCover book={b} className="aspect-[3/4] w-full" />
                    <p className="mt-2.5 line-clamp-2 min-h-[2.4em] text-sm font-medium leading-snug text-ink">{b.title}</p>
                    <p className="line-clamp-1 text-xs text-ink-soft">{b.author}</p>
                    {b.category ? (
                      <p className="mt-1.5 line-clamp-1 inline-block rounded-full bg-teal-tint px-2 py-0.5 text-[10.5px] font-semibold text-teal-action">
                        {b.category.name}
                      </p>
                    ) : null}
                    <div className="mt-1.5">
                      <AvailabilityBadge available={b.availableCopies} total={b.totalCopies} />
                    </div>
                  </button>
                ))}
          </div>
        </div>
      </section>
    </div>
  );
}
