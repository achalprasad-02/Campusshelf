"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BookMarked, Download, ExternalLink, FileText, History, ScrollText, Search, Sigma, X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  api, useAsyncData, ErrorBox, EmptyState,
  LoginRequiredDialog,
  PageHeader,
  ResourceTypeBadge, BookmarkButton, fmtDate, runMutation,
  DocumentViewerDialog, type ViewerDoc,
} from "../ui";
import { useApp } from "../context";
import {
  CURRICULUM, type CurriculumProgramme, type CurriculumSubject,
} from "../data/curriculumDatabase";

/* Digital Library — academic study-material catalogue.
 *
 * Three primary categories, in order: Syllabus & Scheme (default), Subject
 * Notes, Formula Sheets & Quick Revision.
 *
 *  - "Syllabus & Scheme" is driven by the curriculum catalogue
 *    (data/curriculumDatabase.ts): every supported programme × semester ×
 *    subject of the 2022 and 2025 schemes, each subject attached to the
 *    official VTU syllabus document that actually covers it. The programme
 *    dropdown comes from the official curriculum — never from whatever
 *    resources happen to be imported — so ASH (a teaching department for
 *    common first-year courses) and MCA (postgraduate) are not offered as
 *    undergraduate programmes.
 *  - "Subject Notes" and "Formula Sheets" are drawn from the verified
 *    DigitalResource records and mapped onto the same curriculum catalogue
 *    through subject codes: a resource appears under a programme + semester
 *    exactly when its official subject code appears in that programme's
 *    official course table for that semester (common first-year material
 *    published for every stream is shown under every programme that offers
 *    the stream). Nothing is invented to fill a gap — an empty shelf says so.
 *
 * Provenance stays in the database (sourceName / sourceUrl /
 * verificationStatus); cards show the study material, not source labels. */

type ResourceRow = {
  id: string;
  title: string;
  description: string;
  type: string;
  scheme?: string | null;
  department?: { code: string; name: string } | null;
  subject?: { code: string | null; name: string; semester?: number; scheme?: string } | null;
  subjectCode?: string | null;
  semester: number;
  module?: string | null;
  link: string;
  status?: string;
  isSample?: boolean;
  views?: number;
  createdAt: string;
  documentType?: string | null;
  verificationStatus?: string | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
};

type SavedResourceItem = { id: string; createdAt: string; resource: ResourceRow };
type RecentResource = { id: string; title: string; type: string; subjectCode?: string; ts: number };

/* Three categories, fixed order — Syllabus & Scheme first and default. */
const CATEGORIES = [
  { code: "SYLLABUS", label: "Syllabus & Scheme" },
  { code: "NOTES", label: "Subject Notes" },
  { code: "FORMULA_SHEET", label: "Formula Sheets & Quick Revision" },
] as const;

const CATALOGUE_TYPES = "NOTES,FORMULA_SHEET";
const PAGE_STEP = 60;
const RECENT_KEY = "cs_recent_resources";

const normCode = (s?: string | null) => (s ?? "").toUpperCase().replace(/[\s\-\/]/g, "");
const codeOf = (r: Pick<ResourceRow, "subject" | "subjectCode">) =>
  normCode(r.subject?.code ?? r.subjectCode);
const schemeOf = (r: Pick<ResourceRow, "scheme" | "subject">) =>
  r.scheme ?? r.subject?.scheme ?? null;

function readRecent(): RecentResource[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as RecentResource[]).filter((r) => r && r.id) : [];
  } catch {
    return [];
  }
}

function isDirectPdf(r: Pick<ResourceRow, "documentType" | "link">): boolean {
  if (r.link.startsWith("/")) return true;
  return (r.documentType ?? (r.link.toLowerCase().endsWith(".pdf") ? "EXTERNAL_PDF" : "EXTERNAL_PAGE")) === "EXTERNAL_PDF";
}

function isVideoHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "youtube.com" || host === "www.youtube.com" || host === "youtu.be" || host.endsWith(".youtube.com");
  } catch {
    return false;
  }
}

function inCatalogue(r: ResourceRow): boolean {
  return (
    r.status === "APPROVED" &&
    !r.isSample &&
    r.link.trim() !== "" &&
    (r.verificationStatus ?? "VERIFIED") === "VERIFIED" &&
    !isVideoHost(r.link)
  );
}

/* A resource belongs to a programme + semester exactly when its official
   subject code appears in that programme's official course table for that
   semester. Records without a code are scheme-level or common first-year
   material (published by VTU for every stream of a scheme). */
function applicableTo(r: ResourceRow, scheme: string, progKey: string, semNum: number): boolean {
  if (r.semester !== semNum) return false;
  const sch = schemeOf(r);
  if (sch && sch !== scheme) return false;
  const prog: CurriculumProgramme | undefined = CURRICULUM[scheme]?.[progKey];
  if (!prog) return false;
  const c = codeOf(r);
  if (c) {
    const rows = prog.semesters[semNum] ?? [];
    return rows.some((s: CurriculumSubject) => normCode(s.code) === c);
  }
  if (r.semester <= 2 && r.department?.code === "ASH") return true; // common first-year material
  if (r.department?.code === prog.deptCode) return true;            // department-level document
  return false;
}

/* Programme-level applicability (semester not chosen): the code appears
   anywhere in the programme's official course tables, or the record is
   scheme-level / common first-year material of that scheme */
function applicableProgramme(r: ResourceRow, scheme: string, progKey: string): boolean {
  const prog: CurriculumProgramme | undefined = CURRICULUM[scheme]?.[progKey];
  if (!prog) return false;
  const c = codeOf(r);
  if (c) {
    return Object.values(prog.semesters).some((rows) => rows.some((s: CurriculumSubject) => normCode(s.code) === c));
  }
  if (r.semester <= 2 && r.department?.code === "ASH") return true;
  return r.department?.code === prog.deptCode;
}

const SEM_DOC_FALLBACK_NOTE = "Official syllabus document covering this semester";

export default function DigitalLibrary() {
  const { session, authLoading, goBack } = useApp();
  const isStudent = session?.role === "STUDENT";
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginReturnTo, setLoginReturnTo] = useState("/?view=digital");
  const [category, setCategory] = useState<string>(() => {
    if (typeof window === "undefined") return "SYLLABUS";
    const c = new URLSearchParams(window.location.search).get("category");
    return c && ["SYLLABUS", "NOTES", "FORMULA_SHEET"].includes(c) ? c : "SYLLABUS";
  }); // Syllabus & Scheme opens first

  const promptLogin = (intendedReturnTo = "/?view=digital") => {
    setLoginReturnTo(intendedReturnTo);
    setLoginOpen(true);
  };
  const [schemeFilter, setSchemeFilter] = useState("");
  const [deptKey, setDeptKey] = useState("");
  const [sem, setSem] = useState("");
  const [subjectSel, setSubjectSel] = useState(""); // normalized subject code
  const [moduleFilter, setModuleFilter] = useState("");
  const [codeInput, setCodeInput] = useState("");   // Syllabus: Search Subject Code
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);
  const [recent, setRecent] = useState<RecentResource[]>([]);
  const [viewerDoc, setViewerDoc] = useState<ViewerDoc | null>(null);

  useEffect(() => {
    let cancelled = false;
    const id = window.setTimeout(() => {
      if (!cancelled) setRecent(readRecent());
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQuery(queryInput.trim()), 350);
    return () => clearTimeout(t);
  }, [queryInput]);

  const catalogue = useAsyncData<{ items: ResourceRow[] }>(
    () =>
      !session || authLoading
        ? Promise.resolve({ items: [] })
        : api<{ items: ResourceRow[] }>(`resources?types=${CATALOGUE_TYPES}&take=5000`),
    [session?.id, authLoading],
  );

  const savedQ = useAsyncData<{ items: SavedResourceItem[] }>(
    () => (isStudent ? api("saved-resources") : Promise.resolve({ items: [] })),
    [isStudent, session?.id],
  );
  const savedIds = useMemo(
    () => new Set((savedQ.data?.items ?? []).map((s) => s.resource.id)),
    [savedQ.data],
  );

  const toggleSave = async (resourceId: string) => {
    const okMutation = await runMutation(
      () => api("saved-resources", { method: "POST", json: { resourceId } }),
    );
    if (okMutation) savedQ.refetch();
  };

  const pool = useMemo(
    () => (catalogue.data?.items ?? []).filter(inCatalogue),
    [catalogue.data],
  );

  /* ================= curriculum-derived filter options ================= */

  const schemes = useMemo(() => Object.keys(CURRICULUM).sort(), []);
  const programmes = useMemo(
    () => (schemeFilter ? Object.entries(CURRICULUM[schemeFilter]) : []),
    [schemeFilter],
  );
  const prog: CurriculumProgramme | null = useMemo(
    () => (schemeFilter && deptKey ? CURRICULUM[schemeFilter][deptKey] ?? null : null),
    [schemeFilter, deptKey],
  );
  const semesterOptions = useMemo(
    () => (prog ? Object.keys(prog.semesters).map(Number).sort((a, b) => a - b) : []),
    [prog],
  );
  const semNum = sem ? Number(sem) : null;
  const curriculumSubjects: CurriculumSubject[] = useMemo(
    () => (prog && semNum ? prog.semesters[semNum] ?? [] : []),
    [prog, semNum],
  );

  /* ================= resource-side filters (Notes / Formula) ================= */

  const afterScheme = useMemo(
    () =>
      pool.filter((r) => {
        if (category === "SYLLABUS") return false;
        const wantType = category === "NOTES" ? "NOTES" : "FORMULA_SHEET";
        if (r.type !== wantType) return false;
        if (schemeFilter) {
          const sch = schemeOf(r);
          if (sch && sch !== schemeFilter) return false;
          // records with no scheme at all cannot be placed under a scheme
          if (!sch) return false;
        }
        return true;
      }),
    [pool, category, schemeFilter],
  );

  const afterDept = useMemo(
    () =>
      afterScheme.filter((r) => {
        if (!deptKey) return true;
        return semNum
          ? applicableTo(r, schemeFilter, deptKey, semNum)
          : applicableProgramme(r, schemeFilter, deptKey);
      }),
    [afterScheme, deptKey, semNum, schemeFilter],
  );

  const afterSem = afterDept;

  /* subjects that actually have matching resources — the Subject dropdown for
     Notes / Formula never offers a course whose shelf is empty */
  const resourceSubjects = useMemo(() => {
    const map = new Map<string, { code: string; name: string }>();
    for (const r of afterSem) {
      const c = codeOf(r);
      if (!c) continue;
      const label = cleanSubjectLabel(r.subject?.name ?? "");
      if (!map.has(c)) map.set(c, { code: c, name: r.subjectCode && !r.subject?.code ? displayNameFromTitle(r) : label });
    }
    return [...map.values()].sort((a, b) => a.code.localeCompare(b.code));
  }, [afterSem]);

  const afterSubject = useMemo(
    () => afterSem.filter((r) => !subjectSel || codeOf(r) === subjectSel),
    [afterSem, subjectSel],
  );

  const modules = useMemo(() => {
    const set = new Set<string>();
    for (const r of afterSubject) {
      if (r.module) set.add(r.module);
    }
    return [...set].sort();
  }, [afterSubject]);

  const searched = useMemo(() => {
    const q = query.toLowerCase();
    return afterSubject.filter((r) => {
      if (moduleFilter && r.module !== moduleFilter) return false;
      if (!q) return true;
      const hay = `${r.title} ${r.subject?.name ?? ""} ${r.subject?.code ?? ""} ${r.subjectCode ?? ""} ${r.module ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [afterSubject, moduleFilter, query]);

  /* ================= syllabus tab results (from the curriculum) ================= */

  const syllabusSubjectMatches = useMemo(() => {
    const q = query.toLowerCase();
    const code = normCode(codeInput);
    let rows = curriculumSubjects;
    if (subjectSel) rows = rows.filter((s) => normCode(s.code) === subjectSel);
    if (code) rows = rows.filter((s) => normCode(s.code).includes(code));
    if (q) rows = rows.filter((s) => `${s.name} ${s.code}`.toLowerCase().includes(q));
    return rows;
  }, [curriculumSubjects, subjectSel, codeInput, query]);

  const syllabusDocCards = useMemo(() => {
    /* overview shown before a semester is picked: the programme's complete
       scheme + one card per official semester document */
    if (!prog) return [];
    const cards: { key: string; title: string; badges: string[]; url: string }[] = [];
    cards.push({
      key: "scheme-doc",
      title: `Complete official Scheme & Syllabus — ${prog.name}`,
      badges: [schemeFilter, "All semesters"],
      url: prog.schemeDoc,
    });
    for (const s of semesterOptions) {
      const url = prog.syllabusDocs[s] ?? prog.schemeDoc;
      cards.push({
        key: `sem-${s}`,
        title: `Semester ${s} syllabus document`,
        badges: [schemeFilter, `Semester ${s}`, url === prog.schemeDoc ? "Official scheme document" : SEM_DOC_FALLBACK_NOTE],
        url,
      });
    }
    return cards;
  }, [prog, schemeFilter, semesterOptions]);

  /* ================= category counts ================= */

  const categoryCounts = useMemo(() => {
    const q = query.toLowerCase();
    const matchExtras = (r: ResourceRow) => {
      if (schemeFilter) {
        const sch = schemeOf(r);
        if (!sch || sch !== schemeFilter) return false;
      }
      if (deptKey) {
        const okDept = semNum
          ? applicableTo(r, schemeFilter, deptKey, semNum)
          : applicableProgramme(r, schemeFilter, deptKey);
        if (!okDept) return false;
      }
      if (subjectSel && codeOf(r) !== subjectSel) return false;
      if (moduleFilter && r.module !== moduleFilter) return false;
      if (q) {
        const hay = `${r.title} ${r.subject?.name ?? ""} ${r.subject?.code ?? ""} ${r.subjectCode ?? ""} ${r.module ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    };
    const syllabusCount = schemeFilter
      ? deptKey
        ? semNum
          ? syllabusSubjectMatches.length
          : Object.values(CURRICULUM[schemeFilter][deptKey].semesters).reduce((n, rows) => n + rows.length, 0)
        : Object.values(CURRICULUM[schemeFilter]).reduce(
            (n, p) => n + Object.values(p.semesters).reduce((m, rows) => m + rows.length, 0),
            0,
          )
      : Object.values(CURRICULUM).reduce(
          (n, progs) =>
            n +
            Object.values(progs).reduce(
              (m, p) => m + Object.values(p.semesters).reduce((k, rows) => k + rows.length, 0),
              0,
            ),
          0,
        );
    return {
      SYLLABUS: syllabusCount,
      NOTES: pool.filter((r) => r.type === "NOTES" && matchExtras(r)).length,
      FORMULA_SHEET: pool.filter((r) => r.type === "FORMULA_SHEET" && matchExtras(r)).length,
    } as Record<string, number>;
  }, [pool, schemeFilter, deptKey, semNum, subjectSel, moduleFilter, query, syllabusSubjectMatches]);

  const results = category === "SYLLABUS" ? [] : searched;
  const shown = results.slice(0, visibleCount);

  /* ================= interactions ================= */

  const trackResourceOpen = (r: ResourceRow) => {
    void api(`resources/${r.id}/view`, { method: "POST" }).catch(() => undefined);
    if (session?.role === "STUDENT") {
      void api("recently-viewed", {
        method: "POST",
        json: { itemType: "RESOURCE", itemId: r.id, title: r.title },
      }).catch(() => undefined);
    }
    try {
      const rest = recent.filter((e) => e.id !== r.id);
      const next: RecentResource[] = [
        { id: r.id, title: r.title, type: r.type, subjectCode: r.subject?.code ?? r.subjectCode ?? undefined, ts: Date.now() },
        ...rest,
      ].slice(0, 6);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      setRecent(next);
    } catch {
      // storage unavailable — ignore
    }
  };

  const openMaterial = (r: ResourceRow) => {
    if (!session) {
      promptLogin("/?view=digital");
      return;
    }
    trackResourceOpen(r);
    const host = (() => {
      try {
        return new URL(r.link).hostname;
      } catch {
        return "";
      }
    })();
    const local = r.link.startsWith("/");
    const viewerFriendly =
      local ||
      (isDirectPdf(r) && (host === "vtu.ac.in" || host === "www.vtu.ac.in")) ||
      host.includes("drive.google.com");
    if (viewerFriendly) {
      const schemeLabel = schemeOf(r);
      setViewerDoc({
        title: r.title,
        url: r.link,
        documentType: "EXTERNAL_PDF",
        downloadAllowed: local || (isDirectPdf(r) && (host === "vtu.ac.in" || host === "www.vtu.ac.in")),
        metaBadges: [
          ...(schemeLabel ? [schemeLabel] : []),
          `Semester ${r.semester}`,
          ...(r.module ? [r.module] : []),
        ],
        openLabel: local ? "Open PDF in New Tab" : "Open in New Tab",
      });
      return;
    }
    window.open(r.link, "_blank", "noopener,noreferrer");
  };

  const openSyllabus = (title: string, url: string, badges: string[]) => {
    if (!session) {
      promptLogin("/?view=digital");
      return;
    }
    setViewerDoc({
      title,
      url,
      documentType: "EXTERNAL_PDF",
      downloadAllowed: url.startsWith("/") || (() => { try { const h = new URL(url).hostname; return h === "vtu.ac.in" || h === "www.vtu.ac.in"; } catch { return false; } })(),
      metaBadges: badges,
      openLabel: "Open Syllabus in New Tab",
    });
  };

  const cascade = (patch: {
    scheme?: string; dept?: string; sem?: string; subject?: string; module?: string;
  }) => {
    if (!session) {
      promptLogin("/?view=digital");
      return;
    }
    const norm = (v?: string) => (v === undefined ? undefined : v === "" || v.startsWith("ALL_") ? "" : v);
    if (patch.scheme !== undefined) {
      setSchemeFilter(norm(patch.scheme)!);
      setDeptKey(""); setSem(""); setSubjectSel(""); setModuleFilter("");
      setCodeInput("");
    } else if (patch.dept !== undefined) {
      setDeptKey(norm(patch.dept)!); setSem(""); setSubjectSel(""); setModuleFilter("");
      setCodeInput("");
    } else if (patch.sem !== undefined) {
      setSem(norm(patch.sem)!); setSubjectSel(""); setModuleFilter("");
    } else if (patch.subject !== undefined) {
      setSubjectSel(norm(patch.subject)!); setModuleFilter("");
    } else if (patch.module !== undefined) {
      setModuleFilter(norm(patch.module)!);
    }
    setVisibleCount(PAGE_STEP);
  };

  const onCategoryChange = (code: string) => {
    if (!session) {
      promptLogin(`/?view=digital&category=${encodeURIComponent(code)}`);
      return;
    }
    setCategory(code);
    setSubjectSel("");
    setModuleFilter("");
    setVisibleCount(PAGE_STEP);
  };

  const hasActiveFilters = Boolean(schemeFilter || deptKey || sem || subjectSel || moduleFilter || query || codeInput);
  const resetFilters = () => {
    setSchemeFilter(""); setDeptKey(""); setSem(""); setSubjectSel(""); setModuleFilter("");
    setQueryInput(""); setQuery(""); setCodeInput("");
    setVisibleCount(PAGE_STEP);
  };

  const removeRecent = (id: string) => {
    try {
      const next = recent.filter((e) => e.id !== id);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      setRecent(next);
    } catch {
      setRecent(recent.filter((e) => e.id !== id));
    }
  };

  const clearRecent = () => {
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {
      // storage unavailable — ignore
    }
    setRecent([]);
  };

  const recentResources = recent
    .map((r) => pool.find((a) => a.id === r.id))
    .filter((r): r is ResourceRow => !!r);

  const activeCategoryLabel = CATEGORIES.find((c) => c.code === category)?.label ?? "";
  const inputCls = "h-11 w-full border-teal-deep/15 bg-panel text-ink";
  const isSyllabus = category === "SYLLABUS";

  /* ================= render ================= */

  return (
    <section className="bg-mist" aria-label="Digital Library — study material catalogue">
      {/* Shared page header */}
      <PageHeader
        title="Digital Library"
        subtitle="Academic Resource Centre"
        onBack={() => goBack({ name: "landing" })}
        aside={
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-action" />
            <Input
              value={queryInput}
              onChange={(e) => {
                if (!session) {
                  promptLogin("/?view=digital");
                  return;
                }
                setQueryInput(e.target.value);
              }}
              placeholder={isSyllabus ? "Search subjects by name or code…" : "Search by title, subject, subject code or module…"}
              className="h-11 border-teal-deep/15 bg-panel pl-9 text-ink placeholder:text-ink-soft/70"
              aria-label={isSyllabus ? "Search subjects by name or code" : "Search study material by title, subject, subject code or module"}
            />
          </div>
        }
      />

      <div className="mx-auto max-w-7xl px-4 pb-8 pt-6 sm:px-6">
        {/* Three primary categories — Syllabus & Scheme first and default */}
        <div
          className="cs-scroll-teal -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
          role="group"
          aria-label="Resource type"
        >
          {CATEGORIES.map((c) => {
            const active = category === c.code;
            const count = categoryCounts[c.code] ?? 0;
            return (
              <button
                key={c.code}
                type="button"
                onClick={() => onCategoryChange(c.code)}
                aria-pressed={active}
                className={`inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold transition ${
                  active
                    ? "border-teal-action bg-teal-action text-white shadow-teal-soft"
                    : "border-teal-action/30 bg-panel text-teal-action hover:bg-teal-tint/60 hover:text-teal-deep"
                }`}
              >
                {c.code === "SYLLABUS" ? (
                  <ScrollText className="h-4 w-4" aria-hidden="true" />
                ) : c.code === "NOTES" ? (
                  <BookMarked className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Sigma className="h-4 w-4" aria-hidden="true" />
                )}
                {c.label}
                <span
                  className={`rounded-full px-1.5 py-px text-[10px] font-bold tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-teal-tint text-teal-deep"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Filters — Scheme → Department/Programme → Semester → Subject (+ Module
            for notes & formula sheets; + subject-code search for the syllabus) */}
        <div className="card-teal mt-4 rounded-xl p-4 sm:p-5">
          <div className={`grid gap-3 sm:grid-cols-2 ${isSyllabus ? "lg:grid-cols-6" : "lg:grid-cols-5"}`}>
            <div className="space-y-1.5">
              <Label htmlFor="dl-scheme" className="text-ink">Scheme</Label>
              <Select value={schemeFilter} onValueChange={(v) => cascade({ scheme: v })}>
                <SelectTrigger id="dl-scheme" className={inputCls} aria-label="Select Scheme">
                  <SelectValue placeholder="All schemes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL_SCHEMES">All schemes</SelectItem>
                  {schemes.map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dl-dept" className="text-ink">Department / Programme</Label>
              <Select value={deptKey} onValueChange={(v) => cascade({ dept: v })} disabled={!schemeFilter}>
                <SelectTrigger id="dl-dept" className={inputCls} aria-label="Select Department / Programme">
                  <SelectValue placeholder={schemeFilter ? "All departments" : "Choose scheme first"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL_DEPTS">All departments</SelectItem>
                  {programmes.map(([key, p]) => (
                    <SelectItem key={key} value={key}>{key} — {p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dl-sem" className="text-ink">Semester</Label>
              <Select value={sem} onValueChange={(v) => cascade({ sem: v })} disabled={!deptKey}>
                <SelectTrigger id="dl-sem" className={inputCls} aria-label="Select Semester">
                  <SelectValue placeholder={deptKey ? "All semesters" : "Choose department first"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL_SEMS">All semesters</SelectItem>
                  {semesterOptions.map((s) => (
                    <SelectItem key={s} value={String(s)}>Semester {s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {isSyllabus ? (
              <div className="space-y-1.5">
                <Label htmlFor="dl-code" className="text-ink">Search Subject Code</Label>
                <div className="relative">
                  <Input
                    id="dl-code"
                    value={codeInput}
                    onChange={(e) => {
                      if (!session) {
                        promptLogin("/?view=digital");
                        return;
                      }
                      setCodeInput(e.target.value.toUpperCase());
                    }}
                    placeholder="e.g. BCS301 or 1BMATS101"
                    className={inputCls}
                    aria-label="Search Subject Code"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="dl-subj" className="text-ink">Subject</Label>
                <Select value={subjectSel} onValueChange={(v) => cascade({ subject: v })} disabled={resourceSubjects.length === 0}>
                  <SelectTrigger id="dl-subj" className={inputCls} aria-label="Select Subject">
                    <SelectValue placeholder="All subjects" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL_SUBS">All subjects</SelectItem>
                    {resourceSubjects.map((s) => (
                      <SelectItem key={s.code} value={s.code}>
                        {s.code}{s.name ? ` — ${s.name}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {isSyllabus ? (
              <div className="space-y-1.5">
                <Label htmlFor="dl-subj-syl" className="text-ink">Subject</Label>
                <Select value={subjectSel} onValueChange={(v) => cascade({ subject: v })} disabled={curriculumSubjects.length === 0}>
                  <SelectTrigger id="dl-subj-syl" className={inputCls} aria-label="Select Subject">
                    <SelectValue placeholder="All subjects" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL_SUBS">All subjects</SelectItem>
                    {curriculumSubjects.map((s) => (
                      <SelectItem key={s.code} value={normCode(s.code)}>
                        {s.code} — {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="dl-mod" className="text-ink">Module / Topic</Label>
                <Select
                  value={moduleFilter}
                  onValueChange={(v) => cascade({ module: v })}
                  disabled={modules.length === 0}
                >
                  <SelectTrigger id="dl-mod" className={inputCls} aria-label="Select Module / Topic">
                    <SelectValue placeholder="All modules" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL_MODS">All modules</SelectItem>
                    {modules.map((m) => (
                      <SelectItem key={m} value={m}>{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-teal-deep/10 pt-3">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-slate-500">
              {[
                activeCategoryLabel,
                schemeFilter,
                deptKey && prog ? `${deptKey} — ${prog.name}` : "",
                sem ? `Semester ${sem}` : "",
                subjectSel
                  ? isSyllabus
                    ? subjectSel
                    : `${subjectSel}${resourceSubjects.find((s) => s.code === subjectSel)?.name ? ` · ${resourceSubjects.find((s) => s.code === subjectSel)!.name}` : ""}`
                  : "",
                moduleFilter,
                codeInput && isSyllabus ? `code: ${codeInput}` : "",
              ]
                .filter(Boolean)
                .map((chip, i) => (
                  <span key={`${chip}-${i}`} className="rounded-full bg-[#e8f1ef] px-2.5 py-1 font-medium text-[#285b5a]">
                    {chip}
                  </span>
                ))}
              <span aria-live="polite">
                {isSyllabus
                  ? prog && semNum
                    ? `${syllabusSubjectMatches.length} subject${syllabusSubjectMatches.length === 1 ? "" : "s"} on this shelf`
                    : ""
                  : `${results.length} material${results.length === 1 ? "" : "s"}`}
              </span>
            </div>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-xl border border-[#b8cfca] px-4 py-2 text-sm font-semibold text-[#1f6868] hover:bg-[#edf5f3]"
              >
                Clear all filters
              </button>
            ) : null}
          </div>
        </div>

        {/* Catalogue results */}
        <div className="mt-5">
          {catalogue.loading && !isSyllabus ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="rounded-xl border border-teal-deep/10 bg-panel p-4">
                  <Skeleton className="h-5 w-28 animate-pulse bg-teal-tint/70" />
                  <Skeleton className="mt-3 h-5 w-full animate-pulse bg-teal-tint/70" />
                  <Skeleton className="mt-2 h-5 w-3/4 animate-pulse bg-teal-tint/70" />
                  <Skeleton className="mt-4 h-10 w-full animate-pulse bg-teal-tint/70" />
                </div>
              ))}
            </div>
          ) : catalogue.error && !isSyllabus ? (
            <ErrorBox message={catalogue.error} onRetry={catalogue.reload} />
          ) : isSyllabus ? (
            /* ---------- Syllabus & Scheme (from the official curriculum) ---------- */
            !schemeFilter ? (
              <EmptyState
                icon={<ScrollText className="h-6 w-6" />}
                title="Choose a scheme to browse the official curriculum"
                hint="The syllabus shelf covers every supported undergraduate programme, semester and subject of the 2022 and 2025 VTU schemes, attached to the official VTU syllabus documents."
              />
            ) : !deptKey ? (
              <EmptyState
                icon={<ScrollText className="h-6 w-6" />}
                title="Choose a department / programme"
                hint="Programmes follow the official VTU curriculum for the selected scheme — first-year common courses stay under their teaching streams."
              />
            ) : !semNum ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {syllabusDocCards.map((card) => (
                  <article key={card.key} className="card-teal flex flex-col rounded-xl p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="gap-1 border-teal-deep/15 bg-panel text-[10.5px] text-ink-soft">
                        <FileText className="h-3 w-3" /> PDF
                      </Badge>
                    </div>
                    <h3 className="mt-2.5 font-semibold leading-snug text-ink">{card.title}</h3>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {card.badges.filter(Boolean).map((b, i) => (
                        <Badge key={`${b}-${i}`} variant="outline" className="border-teal-deep/15 bg-teal-tint text-[10.5px] text-teal-deep">
                          {b}
                        </Badge>
                      ))}
                    </div>
                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                      <Button
                        className="h-10 bg-teal-action text-white hover:bg-teal-action-dark"
                        onClick={() => openSyllabus(card.title, card.url, card.badges)}
                        aria-label={`View syllabus: ${card.title}`}
                      >
                        <ScrollText className="h-4 w-4" /> View Syllabus
                      </Button>
                      <a
                        href={card.url}
                        download
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#b8cfca] px-3.5 text-sm font-semibold text-[#1f6868] transition hover:bg-[#edf5f3]"
                        aria-label={`Download syllabus PDF: ${card.title}`}
                      >
                        <Download className="h-4 w-4" /> Download
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            ) : prog && semNum && curriculumSubjects.length === 0 ? (
              /* e.g. 2025-scheme Semester 8: official structure is online
                 electives + internship — show the official document itself */
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {[syllabusDocCards.find((c) => c.key === `sem-${semNum}`)].filter(Boolean).map((card) => (
                  <article key={card!.key} className="card-teal flex flex-col rounded-xl p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="gap-1 border-teal-deep/15 bg-panel text-[10.5px] text-ink-soft">
                        <FileText className="h-3 w-3" /> PDF
                      </Badge>
                    </div>
                    <h3 className="mt-2.5 font-semibold leading-snug text-ink">{card!.title}</h3>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {card!.badges.filter(Boolean).map((b, i) => (
                        <Badge key={`${b}-${i}`} variant="outline" className="border-teal-deep/15 bg-teal-tint text-[10.5px] text-teal-deep">
                          {b}
                        </Badge>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-ink-soft">
                      This semester's official curriculum lists online electives, internship and project work rather than fixed classroom subjects.
                    </p>
                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                      <Button
                        className="h-10 bg-teal-action text-white hover:bg-teal-action-dark"
                        onClick={() => openSyllabus(card!.title, card!.url, card!.badges)}
                        aria-label={`View syllabus: ${card!.title}`}
                      >
                        <ScrollText className="h-4 w-4" /> View Syllabus
                      </Button>
                      <a
                        href={card!.url}
                        download
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#b8cfca] px-3.5 text-sm font-semibold text-[#1f6868] transition hover:bg-[#edf5f3]"
                        aria-label={`Download syllabus PDF: ${card!.title}`}
                      >
                        <Download className="h-4 w-4" /> Download
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            ) : syllabusSubjectMatches.length === 0 ? (
              <EmptyState
                icon={<ScrollText className="h-6 w-6" />}
                title="No subject matches this search on the selected shelf"
                hint="Try a different subject code or clear the search — every subject of the official course table is listed here with its syllabus document."
              />
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {syllabusSubjectMatches.map((s) => {
                    const url = s.syllabusUrl ?? prog?.syllabusDocs[semNum!] ?? prog?.streamSchemeDoc ?? prog?.schemeDoc ?? "";
                    const covered = s.syllabusUrl
                      ? "Official syllabus for this subject"
                      : prog?.syllabusDocs[semNum!]
                        ? "Section of the official programme syllabus document"
                        : "Official scheme document of the first-year stream";
                    return (
                      <article key={s.code} className="card-teal flex flex-col rounded-xl p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className="gap-1 border-teal-deep/15 bg-panel text-[10.5px] text-ink-soft">
                            <FileText className="h-3 w-3" /> PDF
                          </Badge>
                          {s.category ? (
                            <Badge variant="outline" className="border-teal-deep/15 bg-panel text-[10.5px] text-ink-soft">
                              {s.category}
                            </Badge>
                          ) : null}
                        </div>
                        <h3 className="mt-2.5 font-semibold leading-snug text-ink">
                          Syllabus — {s.name} ({s.code})
                        </h3>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="border-teal-action/30 bg-aqua text-[10.5px] text-teal-deep">
                            {s.code}
                            <span className="font-normal text-ink-soft">· {s.name}</span>
                          </Badge>
                          {schemeFilter ? (
                            <Badge variant="outline" className="border-teal-deep/15 bg-panel text-[10.5px] text-ink-soft">
                              {schemeFilter}
                            </Badge>
                          ) : null}
                          {deptKey ? (
                            <Badge variant="outline" className="border-teal-deep/15 bg-teal-tint text-[10.5px] text-teal-deep">
                              {deptKey}
                            </Badge>
                          ) : null}
                          <Badge variant="outline" className="border-teal-deep/15 bg-panel text-[10.5px] text-ink-soft">
                            Semester {semNum}
                          </Badge>
                        </div>
                        <p className="mt-2 text-xs text-ink-soft">{covered}</p>
                        <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                          <Button
                            className="h-10 bg-teal-action text-white hover:bg-teal-action-dark"
                            onClick={() =>
                              openSyllabus(`Syllabus — ${s.name} (${s.code})`, url, [
                                schemeFilter,
                                deptKey,
                                `Semester ${semNum}`,
                              ])
                            }
                            aria-label={`View syllabus of ${s.code} ${s.name}`}
                          >
                            <ScrollText className="h-4 w-4" /> View Syllabus
                          </Button>
                          <a
                            href={url}
                            download
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#b8cfca] px-3.5 text-sm font-semibold text-[#1f6868] transition hover:bg-[#edf5f3]"
                            aria-label={`Download syllabus PDF: ${s.code}`}
                          >
                            <Download className="h-4 w-4" /> Download
                          </a>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )
          ) : results.length === 0 ? (
            <EmptyState
              icon={<BookMarked className="h-6 w-6" />}
              title="No study material is available for this selection yet"
              hint="Try a different scheme, department, semester, subject or module — or clear the search. Only actual verified documents are listed, so an empty shelf is never filled with placeholders."
            />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {shown.map((r) => {
                  const pdf = isDirectPdf(r);
                  const host = (() => {
                    try {
                      return new URL(r.link).hostname;
                    } catch {
                      return "";
                    }
                  })();
                  const downloadable =
                    r.link.startsWith("/") || (pdf && (host === "vtu.ac.in" || host === "www.vtu.ac.in"));
                  const schemeLabel = schemeOf(r);
                  const codeLabel = r.subject?.code ?? r.subjectCode ?? null;
                  const subjectLabel = r.subject?.name ?? null;
                  const revision = r.sourceName === "CampusShelf";
                  return (
                    <article key={r.id} className="card-teal flex flex-col rounded-xl p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <ResourceTypeBadge type={r.type} />
                        <Badge variant="outline" className="gap-1 border-border bg-panel text-[10.5px] text-ink-soft">
                          {pdf ? (
                            <>
                              <FileText className="h-3 w-3" /> PDF
                            </>
                          ) : (
                            <>
                              <ExternalLink className="h-3 w-3" /> Web page
                            </>
                          )}
                        </Badge>
                        {revision ? (
                          <Badge variant="outline" className="gap-1 border-coral/40 bg-coral-tint text-[10px] font-semibold text-coral-deep">
                            CampusShelf Revision Sheet
                          </Badge>
                        ) : null}
                        {isStudent ? (
                          <BookmarkButton
                            saved={savedIds.has(r.id)}
                            onClick={() => void toggleSave(r.id)}
                            className="ml-auto"
                          />
                        ) : null}
                      </div>

                      <h3 className="mt-2.5 font-semibold leading-snug text-ink line-clamp-2">
                        {r.title}
                      </h3>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {codeLabel ? (
                          <Badge variant="outline" className="border-teal-action/30 bg-aqua gap-1 text-[10.5px] text-teal-deep">
                            {codeLabel}
                            {subjectLabel ? <span className="font-normal text-ink-soft">· {subjectLabel}</span> : null}
                          </Badge>
                        ) : null}
                        {schemeLabel ? (
                          <Badge variant="outline" className="border-teal-deep/15 bg-panel text-[10.5px] text-ink-soft">
                            {schemeLabel}
                          </Badge>
                        ) : null}
                        <Badge variant="outline" className="border-teal-deep/15 bg-panel text-[10.5px] text-ink-soft">
                          Semester {r.semester}
                        </Badge>
                        {r.module ? (
                          <Badge variant="outline" className="border-teal-deep/15 bg-panel text-[10.5px] text-ink-soft">
                            {r.module}
                          </Badge>
                        ) : null}
                      </div>

                      <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                        <Button
                          className="h-10 bg-teal-action text-white hover:bg-teal-action-dark"
                          onClick={() => openMaterial(r)}
                          aria-label={`View material: ${r.title}`}
                        >
                          <BookMarked className="h-4 w-4" /> View Material
                        </Button>
                        {downloadable ? (
                          <a
                            href={r.link}
                            download
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#b8cfca] px-3.5 text-sm font-semibold text-[#1f6868] transition hover:bg-[#edf5f3]"
                            aria-label={`Download PDF: ${r.title}`}
                          >
                            <Download className="h-4 w-4" /> Download
                          </a>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
              {results.length > shown.length ? (
                <div className="mt-6 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      if (!session) {
                        promptLogin("/?view=digital");
                        return;
                      }
                      setVisibleCount((n) => n + PAGE_STEP);
                    }}
                    className="rounded-xl border border-[#b8cfca] bg-white px-5 py-2.5 text-sm font-semibold text-[#1f6868] transition hover:bg-[#edf5f3]"
                  >
                    Show more materials ({results.length - shown.length} remaining)
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>

        {/* Recently viewed (this browser) — secondary section with per-item remove */}
        {recentResources.length > 0 ? (
          <section
            className="mt-8 rounded-xl border border-teal-deep/10 bg-panel p-4 shadow-teal-soft sm:p-5"
            aria-label="Recently viewed resources"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-display font-bold text-ink">
                <History className="h-4 w-4 text-teal-action" /> Recently viewed
              </p>
              <button
                type="button"
                onClick={clearRecent}
                className="rounded-lg border border-[#b8cfca] px-3 py-1.5 text-xs font-semibold text-[#1f6868] transition hover:bg-[#edf5f3]"
                aria-label="Clear all recently viewed items"
              >
                Clear all
              </button>
            </div>
            <div className="cs-scroll-teal mt-3 flex gap-2 overflow-x-auto pb-1">
              {recentResources.map((r) => (
                <div
                  key={r.id}
                  className="group relative w-56 shrink-0 rounded-lg border border-teal-deep/10 bg-aqua/60 px-3 py-2 transition hover:border-teal-action/40 hover:bg-teal-tint/60"
                >
                  <button
                    type="button"
                    onClick={() => openMaterial(r)}
                    className="block w-full pr-5 text-left"
                    aria-label={`Open again: ${r.title}`}
                  >
                    <span className="block truncate text-sm font-medium text-ink">{r.title}</span>
                    <span className="mt-0.5 block text-[11px] text-ink-soft">
                      {r.subject?.code ?? r.subjectCode ?? "General"} · open again
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeRecent(r.id)}
                    className="absolute right-1.5 top-1.5 rounded-full p-1 text-ink-soft/70 transition hover:bg-coral-tint hover:text-coral-deep"
                    aria-label={`Remove ${r.title} from recently viewed`}
                    title="Remove from recently viewed"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Embedded document reader (official PDFs stream through CampusShelf) */}
        <DocumentViewerDialog open={!!viewerDoc} onOpenChange={(o) => !o && setViewerDoc(null)} doc={viewerDoc} />

        {/* Saved bookmarks (students) */}
        {isStudent ? (
          <section
            className="mt-6 rounded-xl border border-teal-deep/10 bg-aqua/60 p-4 sm:p-5"
            aria-label="Saved resources"
          >
            <p className="flex items-center gap-2 font-display font-bold text-ink">
              <BookMarked className="h-4 w-4 text-coral-deep" /> My saved materials
            </p>
            {savedQ.loading && !savedQ.data ? (
              <Skeleton className="mt-3 h-14 w-full animate-pulse bg-teal-tint/70" />
            ) : (savedQ.data?.items.length ?? 0) === 0 ? (
              <p className="mt-2 text-sm text-ink-soft">
                Tap the bookmark icon on any material card to keep it here for quick access.
              </p>
            ) : (
              <ul className="cs-scroll-teal mt-3 max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {(savedQ.data?.items ?? []).map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => openMaterial(s.resource)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-teal-deep/10 bg-panel px-3 py-2 text-left transition hover:border-teal-action/40 hover:shadow-teal-soft"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ink">{s.resource.title}</span>
                        <span className="block text-[11px] text-ink-soft">
                          {s.resource.subject?.code ?? s.resource.subjectCode ?? "General"} · {s.resource.module ?? "All modules"} · added {fmtDate(s.createdAt)}
                        </span>
                      </span>
                      <ResourceTypeBadge type={s.resource.type} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </div>

      <LoginRequiredDialog
        open={loginOpen}
        onOpenChange={setLoginOpen}
        returnTo={loginReturnTo}
      />
    </section>
  );
}

/* Display name for records that carry only a subjectCode (no Subject row):
   pull the course title out of the record title, e.g.
   "1BMATCS301 · Probability… — CampusShelf Revision Sheet" -> "Probability…" */
function displayNameFromTitle(r: ResourceRow): string {
  const m = r.title.match(/·\s*(.+?)\s+—\s+CampusShelf/);
  return m ? m[1] : "";
}

/* A few legacy Subject rows carry layout bleed from their import
   ("Social Connect and Responsibility AEC/ Ability Enhancement Course…") —
   trim the bleed for display only, the underlying record is untouched. */
function cleanSubjectLabel(n: string): string {
  let s = (n ?? "").trim();
  s = s.replace(/^#+\s*/, "");
  for (const cut of [" AEC/", " AEC ", " SEC ", " ESC ", " IPCC", " PCC ", " Course Code:", " TD", "Total Marks"]) {
    const i = s.indexOf(cut);
    if (i > 12) s = s.slice(0, i);
  }
  s = s.trim();
  return s || n;
}
