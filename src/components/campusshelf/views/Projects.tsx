"use client";

import { useMemo, useState } from "react";
import {
  Building2, CalendarDays, CheckCircle2, ExternalLink, FolderOpen, GitBranch, Info, Layers, Link2,
  Network, ShieldCheck, Sparkles, Users, Wrench, X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { api, useAsyncData, ErrorBox, EmptyState, LoginRequiredDialog, PageHeader } from "../ui";
import { useApp } from "../context";

type ArchiveDepartment = { code: string; label: string; short: string };

type MatchType = "exact" | "related" | "cross";

type ArchiveProject = {
  id: string;
  title: string;
  summary: string;
  departments: string[];
  academicYear: string;
  technologies: string[];
  creators: string | null;
  institution: string | null;
  originalDepartment: string | null;
  status: string | null;
  eventYear: string | null;
  verificationStatus: string;
  sourceLabel: string;
  sourceUrl: string;
  notes: string | null;
  matchType: MatchType | null;
};

type ArchiveResponse = {
  items: ArchiveProject[];
  total: number;
  departments: ArchiveDepartment[];
  exactCount: number;
  fallbackUsed: boolean;
  filtered: boolean;
};

/* Fixed academic-year options — canonical en-dash values. Records store
   the year exactly as their source reports it, so multi-year periods
   (e.g. "2022–2026") never match an individual year filter and unknown
   years live under "Year Not Specified". */
const YEAR_OPTIONS = [
  "2020–21",
  "2021–22",
  "2022–23",
  "2023–24",
  "2024–25",
  "2025–26",
  "2026–27",
  "Year Not Specified",
];

const YEAR_NOT_SPECIFIED = "Year Not Specified";
const ALL = "ALL";

function deptLabel(code: string, departments: ArchiveDepartment[]): string {
  return departments.find((d) => d.code === code)?.short ?? code;
}

/* ============ Source-label badge (what kind of reference is this?) ============ */

function SourceLabelBadge({ label }: { label: string }) {
  const isRvitm = label.startsWith("RVITM");
  return (
    <Badge
      variant="outline"
      className={
        isRvitm
          ? "gap-1 border-teal-action/50 bg-teal-tint text-[10px] font-semibold text-teal-deep"
          : "gap-1 border-coral/40 bg-coral-tint text-[10px] font-semibold text-coral-deep"
      }
    >
      <ExternalLink className="h-3 w-3" /> {label}
    </Badge>
  );
}

/* ============ Match-type badge (why is this card shown?) ============ */

function MatchTypeBadge({ matchType }: { matchType: MatchType }) {
  if (matchType === "exact") {
    return (
      <Badge variant="outline" className="gap-1 border-teal-action/40 bg-teal-tint text-[10px] font-semibold text-teal-deep">
        <CheckCircle2 className="h-3 w-3" /> Exact Match
      </Badge>
    );
  }
  if (matchType === "related") {
    return (
      <Badge variant="outline" className="gap-1 border-coral/40 bg-coral-tint text-[10px] font-semibold text-coral-deep">
        <GitBranch className="h-3 w-3" /> Related Project
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-1 border-coral/40 bg-coral-tint text-[10px] font-semibold text-coral-deep">
      <Network className="h-3 w-3" /> Cross-disciplinary Reference
    </Badge>
  );
}

/* ============ Generic project thumbnail (no invented imagery) ============ */

function ProjectThumbnail() {
  return (
    <div
      className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-teal-action/25 bg-gradient-to-br from-teal-tint via-aqua to-teal-tint shadow-inner"
      aria-hidden="true"
    >
      <FolderOpen className="h-7 w-7 text-teal-action" />
    </div>
  );
}

/* ============ Single project card ============ */

function ProjectCard({
  p,
  departments,
  onOpenDetails,
}: {
  p: ArchiveProject;
  departments: ArchiveDepartment[];
  onOpenDetails: (p: ArchiveProject) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const longSummary = p.summary.length > 170;

  return (
    <article className="card-teal flex flex-col rounded-xl p-5">
      <div className="flex items-start gap-4">
        <ProjectThumbnail />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <SourceLabelBadge label={p.sourceLabel} />
            {p.eventYear ? (
              <Badge variant="outline" className="gap-1 border-coral/40 bg-coral-tint text-[10px] font-semibold text-coral-deep">
                <CalendarDays className="h-3 w-3" /> Event Year {p.eventYear}
              </Badge>
            ) : null}
            {p.matchType ? <MatchTypeBadge matchType={p.matchType} /> : null}
            {p.status ? (
              <Badge variant="outline" className="gap-1 border-teal-action/30 bg-teal-tint text-[10px] font-medium text-teal-deep">
                <Sparkles className="h-3 w-3" /> {p.status}
              </Badge>
            ) : null}
          </div>
          <h3 className="mt-2 font-display text-lg font-bold leading-snug text-ink">{p.title}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {p.departments.map((d) => (
              <Badge key={d} variant="outline" className="border-teal-action/30 bg-teal-tint text-[11px] text-teal-deep">
                {deptLabel(d, departments)}
              </Badge>
            ))}
            <Badge
              variant="outline"
              className={
                p.academicYear === YEAR_NOT_SPECIFIED
                  ? "border-teal-deep/15 bg-panel text-[11px] italic text-ink-soft"
                  : "border-teal-deep/20 bg-aqua text-[11px] text-teal-deep"
              }
            >
              {p.academicYear === YEAR_NOT_SPECIFIED ? "Year Not Specified" : p.academicYear}
            </Badge>
          </div>
        </div>
      </div>

      <div className="flex-1">
        <p className={`mt-3 text-sm leading-relaxed text-ink-soft ${expanded ? "" : "line-clamp-3"}`}>
          {p.summary}
        </p>
        {longSummary ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="mt-1.5 min-h-[32px] w-fit text-xs font-semibold text-teal-action underline-offset-2 hover:underline"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        ) : null}

        {p.technologies.length > 0 ? (
          <div className="mt-3">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-ink-soft/70">
              <Wrench className="h-3 w-3" /> Technologies
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {p.technologies.map((t, i) => (
                <Badge
                  key={`${t}-${i}`}
                  variant="outline"
                  className="border-teal-action/25 bg-teal-tint/70 px-1.5 text-[10px] font-normal text-teal-deep"
                >
                  {t}
                </Badge>
              ))}
            </div>
          </div>
        ) : null}

        {p.institution ? (
          <p className="mt-3 inline-flex items-start gap-1.5 text-xs leading-relaxed text-ink-soft">
            <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-action" /> {p.institution}
          </p>
        ) : null}
        {p.creators ? (
          <p className="mt-1.5 inline-flex items-start gap-1.5 text-xs leading-relaxed text-ink-soft">
            <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-action" /> {p.creators}
          </p>
        ) : null}
      </div>

      <footer className="mt-4 flex flex-wrap items-center gap-2 border-t border-teal-deep/10 pt-4">
        <a
          href={p.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-teal-action px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-action-dark"
        >
          View Original Project <ExternalLink className="h-3.5 w-3.5" />
        </a>
        <Button
          variant="outline"
          className="min-h-[36px] border-teal-deep/20 bg-panel px-3 py-2 text-xs font-semibold text-teal-deep hover:bg-teal-tint hover:text-ink"
          onClick={() => onOpenDetails(p)}
        >
          <Info className="h-3.5 w-3.5" /> View details
        </Button>
        <p className="mt-1 w-full text-[11px] leading-relaxed text-ink-soft/70">
          {p.sourceLabel} — CampusShelf links to the original public work; the record is not a college submission.
        </p>
      </footer>
    </article>
  );
}

/* ============ Detail dialog ============ */

function ProjectDetailsDialog({
  project,
  departments,
  onClose,
}: {
  project: ArchiveProject | null;
  departments: ArchiveDepartment[];
  onClose: () => void;
}) {
  return (
    <Dialog open={project !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto border-teal-deep/15 bg-panel">
        {project ? (
          <>
            <DialogHeader>
              <div className="flex items-start gap-3">
                <ProjectThumbnail />
                <div className="min-w-0">
                  <DialogTitle className="font-display text-xl font-bold leading-snug text-ink">
                    {project.title}
                  </DialogTitle>
                  <DialogDescription className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {project.departments.map((d) => (
                      <Badge key={d} variant="outline" className="border-teal-action/30 bg-teal-tint text-[10px] text-teal-deep">
                        {deptLabel(d, departments)}
                      </Badge>
                    ))}
                    <Badge variant="outline" className="border-teal-deep/20 bg-aqua text-[10px] text-teal-deep">
                      {project.academicYear === YEAR_NOT_SPECIFIED ? "Year Not Specified" : project.academicYear}
                    </Badge>
                    {project.status ? (
                      <Badge variant="outline" className="border-teal-action/30 bg-teal-tint text-[10px] text-teal-deep">
                        {project.status}
                      </Badge>
                    ) : null}
                    {project.eventYear ? (
                      <Badge variant="outline" className="gap-1 border-coral/40 bg-coral-tint text-[10px] font-semibold text-coral-deep">
                        <CalendarDays className="h-3 w-3" /> Event Year {project.eventYear}
                      </Badge>
                    ) : null}
                    {project.matchType ? <MatchTypeBadge matchType={project.matchType} /> : null}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <p className="text-sm leading-relaxed text-ink-soft">{project.summary}</p>

            <dl className="space-y-2.5 rounded-xl border border-teal-deep/10 bg-aqua/60 p-4 text-sm">
              {project.creators ? (
                <div className="flex items-start gap-2">
                  <dt className="flex w-28 shrink-0 items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft/80">
                    <Users className="h-3.5 w-3.5" /> Creators
                  </dt>
                  <dd className="text-ink">{project.creators}</dd>
                </div>
              ) : null}
              {project.institution ? (
                <div className="flex items-start gap-2">
                  <dt className="flex w-28 shrink-0 items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft/80">
                    <Building2 className="h-3.5 w-3.5" /> Institution
                  </dt>
                  <dd className="text-ink">{project.institution}</dd>
                </div>
              ) : null}
              {project.originalDepartment ? (
                <div className="flex items-start gap-2">
                  <dt className="flex w-28 shrink-0 items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft/80">
                    <Layers className="h-3.5 w-3.5" /> Original dept
                  </dt>
                  <dd className="text-ink">{project.originalDepartment}</dd>
                </div>
              ) : null}
              <div className="flex items-start gap-2">
                <dt className="flex w-28 shrink-0 items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft/80">
                  <Layers className="h-3.5 w-3.5" /> Year
                </dt>
                <dd className="text-ink">
                  {project.academicYear}
                  {project.eventYear ? ` · Event Year ${project.eventYear}` : ""}
                </dd>
              </div>
              <div className="flex items-start gap-2">
                <dt className="flex w-28 shrink-0 items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft/80">
                  <ExternalLink className="h-3.5 w-3.5" /> Label
                </dt>
                <dd className="text-ink">{project.sourceLabel}</dd>
              </div>
              {project.technologies.length > 0 ? (
                <div className="flex items-start gap-2">
                  <dt className="flex w-28 shrink-0 items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft/80">
                    <Wrench className="h-3.5 w-3.5" /> Tech
                  </dt>
                  <dd className="text-ink">{project.technologies.join(", ")}</dd>
                </div>
              ) : null}
              <div className="flex items-start gap-2">
                <dt className="flex w-28 shrink-0 items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft/80">
                  <ShieldCheck className="h-3.5 w-3.5" /> Verified
                </dt>
                <dd className="text-ink">
                  {project.verificationStatus === "VERIFIED"
                    ? "Source link checked and accessible"
                    : "Pending re-verification"}
                </dd>
              </div>
              <div className="flex items-start gap-2">
                <dt className="flex w-28 shrink-0 items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft/80">
                  <Link2 className="h-3.5 w-3.5" /> Source
                </dt>
                <dd>
                  <a
                    href={project.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="break-all font-medium text-teal-action underline-offset-2 hover:underline"
                  >
                    {project.sourceUrl}
                  </a>
                </dd>
              </div>
            </dl>

            {project.notes ? (
              <p className="rounded-xl border border-teal-deep/10 bg-coral-tint/40 p-3 text-xs leading-relaxed text-ink-soft">
                <span className="font-semibold text-coral-deep">Source notes: </span>
                {project.notes}
              </p>
            ) : null}

            <a
              href={project.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-teal-action px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-action-dark"
            >
              View Original Project <ExternalLink className="h-4 w-4" />
            </a>
            <p className="text-[11px] leading-relaxed text-ink-soft/70">
              {project.sourceLabel} — this project is publicly available online and is not a submission to this college. All credit for the work stays with its original creators.
            </p>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/* ============ View ============ */

export default function Projects() {
  const { goBack, session, authLoading } = useApp();
  const [initParams] = useState(() => {
    if (typeof window === "undefined") return { dept: ALL, year: ALL };
    const p = new URLSearchParams(window.location.search);
    return {
      dept: p.get("department") || ALL,
      year: p.get("year") || ALL,
    };
  });
  const [department, setDepartment] = useState(initParams.dept);
  const [academicYear, setAcademicYear] = useState(initParams.year);
  const [details, setDetails] = useState<ArchiveProject | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginReturnTo, setLoginReturnTo] = useState("/?view=projects");

  const promptLogin = (intendedReturnTo = "/?view=projects") => {
    setLoginReturnTo(intendedReturnTo);
    setLoginOpen(true);
  };

  const publicDepts = useAsyncData<{ items: { code: string; name: string }[] }>(
    () => api("departments"),
    [],
  );

  const archive = useAsyncData<ArchiveResponse>(() => {
    if (!session || authLoading) {
      return Promise.resolve({
        items: [],
        total: 0,
        departments: [],
        exactCount: 0,
        fallbackUsed: false,
        filtered: false,
      });
    }
    const params = new URLSearchParams();
    if (department !== ALL) params.set("department", department);
    if (academicYear !== ALL) params.set("academicYear", academicYear);
    const qs = params.toString();
    return api<ArchiveResponse>(`archive-projects${qs ? `?${qs}` : ""}`);
  }, [department, academicYear, session?.id, authLoading]);

  const departments = useMemo<ArchiveDepartment[]>(() => {
    if (archive.data?.departments && archive.data.departments.length > 0) {
      return archive.data.departments;
    }
    return (publicDepts.data?.items ?? []).map((d) => ({
      code: d.code,
      label: `${d.code} — ${d.name}`,
      short: d.code,
    }));
  }, [archive.data?.departments, publicDepts.data?.items]);
  const items = archive.data?.items ?? [];
  const total = archive.data?.total ?? 0;
  const exactCount = archive.data?.exactCount ?? 0;
  const fallbackUsed = archive.data?.fallbackUsed ?? false;
  const hasDept = department !== ALL;
  const hasYear = academicYear !== ALL;
  const hasFilters = hasDept || hasYear;
  const hasBoth = hasDept && hasYear;
  const partialFallback =
    fallbackUsed && exactCount === 1 && items.some((p) => p.matchType === "related" || p.matchType === "cross");

  const clearFilters = () => {
    setDepartment(ALL);
    setAcademicYear(ALL);
  };

  const deptShort = hasDept ? deptLabel(department, departments) : null;
  const yearShort = hasYear ? (academicYear === YEAR_NOT_SPECIFIED ? "Not specified" : academicYear) : null;

  return (
    <div className="min-h-full bg-mist">
      {/* ================= Shared page header ================= */}
      <PageHeader title="Project Archive" onBack={() => goBack({ name: "landing" })} />

      {/* ================= Filters + results ================= */}
      <section className="mx-auto max-w-7xl px-4 pb-8 pt-6 sm:px-6 sm:pb-10">
        <div className="card-teal rounded-xl p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pj-dept" className="text-ink">Department</Label>
              <Select
                value={department}
                onValueChange={(v) => {
                  if (!session) {
                    const p = new URLSearchParams({ view: "projects" });
                    if (v !== ALL) p.set("department", v);
                    promptLogin(`/?${p.toString()}`);
                    return;
                  }
                  setDepartment(v);
                }}
              >
                <SelectTrigger id="pj-dept" className="h-11 w-full border-teal-deep/20 bg-panel" aria-label="Department">
                  <SelectValue placeholder="All departments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All departments</SelectItem>
                  {departments.map((d) => (
                    <SelectItem key={d.code} value={d.code}>{d.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pj-year" className="text-ink">Academic Year</Label>
              <Select
                value={academicYear}
                onValueChange={(v) => {
                  if (!session) {
                    const p = new URLSearchParams({ view: "projects" });
                    if (v !== ALL) p.set("year", v);
                    promptLogin(`/?${p.toString()}`);
                    return;
                  }
                  setAcademicYear(v);
                }}
              >
                <SelectTrigger id="pj-year" className="h-11 w-full border-teal-deep/20 bg-panel" aria-label="Academic year">
                  <SelectValue placeholder="All academic years" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All Academic Years</SelectItem>
                  {YEAR_OPTIONS.map((y) => (
                    <SelectItem key={y} value={y}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Active filter chips — keep the selection visible */}
          {hasFilters ? (
            <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Active filters">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">Filters:</span>
              {hasDept ? (
                <Badge variant="outline" className="gap-1 border-teal-action/40 bg-teal-tint px-2 py-1 text-xs font-semibold text-teal-deep">
                  Department: {deptShort}
                  <button
                    type="button"
                    aria-label="Clear department filter"
                    className="ml-0.5 rounded-full p-0.5 hover:bg-teal-deep/10"
                    onClick={() => setDepartment(ALL)}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ) : null}
              {hasYear ? (
                <Badge variant="outline" className="gap-1 border-teal-action/40 bg-teal-tint px-2 py-1 text-xs font-semibold text-teal-deep">
                  Year: {yearShort}
                  <button
                    type="button"
                    aria-label="Clear academic year filter"
                    className="ml-0.5 rounded-full p-0.5 hover:bg-teal-deep/10"
                    onClick={() => setAcademicYear(ALL)}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ) : null}
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-ink-soft" aria-live="polite">
              {archive.loading
                ? "Loading projects…"
                : hasFilters
                  ? `Showing ${items.length} of ${total} public project references · ${exactCount} exact match${exactCount === 1 ? "" : "es"}`
                  : `Showing ${items.length} of ${total} public project reference${total === 1 ? "" : "s"}`}
            </p>
            {hasFilters ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-teal-action hover:bg-teal-tint hover:text-teal-deep"
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>

        {/* Fallback explanation — shown whenever related references fill in for missing exact matches */}
        {archive.data && !archive.loading && !archive.error && fallbackUsed ? (
          <div
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-coral/30 bg-coral-tint/50 p-3.5 text-sm leading-relaxed text-ink-soft"
            role="status"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-coral-deep" />
            <p>
              {exactCount === 0 ? (
                <>
                  <span className="font-semibold text-coral-deep">
                    No exact matches for this combination.
                  </span>{" "}
                  Showing related project references
                  {hasBoth ? " for the selected department and academic year" : ""}.
                </>
              ) : (
                <>
                  Only one exact match exists for this combination — a related project
                  reference is included below.
                </>
              )}
            </p>
          </div>
        ) : null}

        {/* Results */}
        <div className={fallbackUsed && !archive.loading && !archive.error ? "mt-5" : "mt-6"}>
          {!authLoading && !session ? (
            <EmptyState
              icon={<FolderOpen className="h-6 w-6" />}
              title="Sign in to browse the Project Archive"
              hint="Select a department or academic year filter above, or log in to inspect student project abstracts, technologies, and repository links."
              action={
                <Button
                  type="button"
                  className="bg-teal-action font-medium text-white hover:bg-teal-action-dark"
                  onClick={() => promptLogin("/?view=projects")}
                >
                  Login to Browse Projects
                </Button>
              }
            />
          ) : authLoading || archive.loading ? (
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="card-teal rounded-xl p-5">
                  <div className="flex gap-4">
                    <Skeleton className="h-16 w-16 rounded-xl bg-teal-tint/70" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-5 w-24 bg-teal-tint/70" />
                      <Skeleton className="h-6 w-3/4 bg-teal-tint/70" />
                      <Skeleton className="h-5 w-20 bg-teal-tint/70" />
                    </div>
                  </div>
                  <Skeleton className="mt-4 h-4 w-full bg-teal-tint/70" />
                  <Skeleton className="mt-2 h-4 w-full bg-teal-tint/70" />
                  <Skeleton className="mt-2 h-4 w-2/3 bg-teal-tint/70" />
                  <Skeleton className="mt-4 h-9 w-44 bg-teal-tint/70" />
                </div>
              ))}
            </div>
          ) : archive.error ? (
            <ErrorBox message={archive.error} onRetry={archive.reload} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<FolderOpen className="h-6 w-6" />}
              title="No projects found for the selected filters"
              hint="Try a different department or academic year combination, or clear the filters to browse every public project reference."
              action={
                hasFilters ? (
                  <Button
                    variant="outline"
                    className="border-teal-action/40 text-teal-action hover:bg-teal-tint hover:text-teal-deep"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
              {items.map((p) => (
                <ProjectCard key={p.id} p={p} departments={departments} onOpenDetails={setDetails} />
              ))}
            </div>
          )}
        </div>
      </section>

      <ProjectDetailsDialog project={details} departments={departments} onClose={() => setDetails(null)} />
      <LoginRequiredDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        returnTo={loginReturnTo}
      />
    </div>
  );
}
