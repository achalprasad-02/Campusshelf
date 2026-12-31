"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ExternalLink,
  FileText,
  Search,
  ShieldCheck,
} from "lucide-react";
import { DocumentViewerDialog, type ViewerDoc } from "../ui";
import { useApp } from "../context";
import {
  MODEL_PAPER_DATABASE,
  VTU_MODEL_PAPERS_PAGE_URL,
  normalizeModelCode,
  type ModelPaperRecord,
} from "../data/modelPaperDatabase";
import { PYQ_DEPARTMENT_OPTIONS } from "../data/pyqDriveDatabase";

/*
 * Model Question Papers — official VTU PDF lookup.
 *
 * Every record comes from the model-paper database
 * (../data/modelPaperDatabase.ts): each PDF was downloaded from VTU's official
 * model-question-paper page and verified to be a real VTU document whose cover
 * states the matching subject code. "View PDF" embeds the official PDF right
 * here (streamed live through CampusShelf's allow-listed reader proxy, since
 * vtu.ac.in itself blocks third-party framing); "Open in New Tab" opens the
 * same official file directly — the student never passes through any
 * intermediate listing page.
 *
 * The Department/Programme dropdown shows exactly the approved shared
 * programme list (the same list the Previous Year tab uses) — no other
 * programme options are ever appended. Results, however, stay scheme- and
 * department-specific: only subjects with an actual verified model-paper PDF
 * for the selected scheme/department/semester are shown, and Sem 1/2 common
 * subjects stay reachable under every programme that offers them. Subjects
 * without a published model paper are never offered — no fictional results.
 */

const EXACT_UNAVAILABLE_TEXT =
  "Official model question paper is not currently available for this subject.";

const FIRST_YEAR = "First Year";

/* Approved shared department/programme list — identical to the Previous Year
   Question Papers dropdown. The same constant drives both tabs, so they can
   never drift apart. */
const SHARED_DEPARTMENT_ORDER: readonly string[] = PYQ_DEPARTMENT_OPTIONS;

/* A record may generate dropdown options only when it is a verified document
   with a valid subject mapping and a live PDF URL. */
function isListableRecord(r: ModelPaperRecord): boolean {
  return (
    r.verificationStatus === "VERIFIED" &&
    r.pdfUrl.trim() !== "" &&
    normalizeModelCode(r.subjectCode) !== "" &&
    r.subjectName.trim() !== ""
  );
}

/* A record belongs to the selected programme when it lists it. Records tagged
   only "First Year" are the scheme's common first-year subjects — every
   programme offers them, so they match any department. Stream subjects that
   also carry "First Year" (e.g. Civil-stream maths) stay under their own
   programme only. */
function matchesDepartment(r: ModelPaperRecord, department: string): boolean {
  return r.departments.includes(department) || r.departments.every((d) => d === FIRST_YEAR);
}

type SubjectOption = {
  key: string;
  code: string;          // normalized code
  displayCode: string;   // official spelling
  name: string;
};

type CodeHit = {
  norm: string;
  displayCode: string;
  name: string;
  department: string | null;
  semester: number;
};

function recordMatchesCode(r: ModelPaperRecord, code: string): boolean {
  const target = normalizeModelCode(code);
  if (!target) return false;
  if (normalizeModelCode(r.subjectCode) === target) return true;
  return (r.codeAliases ?? []).some((a) => normalizeModelCode(a) === target);
}

/* Department/programme options — exactly the approved shared list, identical
   for both schemes and identical to the Previous Year tab. Actual paper
   results stay scheme-specific: a programme with no verified model papers for
   the selected scheme simply shows the honest unavailable state. "First
   Year" itself is never a selectable department. */
function departmentOptionsFor(_scheme: string): string[] {
  return [...SHARED_DEPARTMENT_ORDER];
}

export default function ModelPapers({
  onRequireLogin,
}: {
  onRequireLogin?: (returnTo: string) => void;
}) {
  const { session } = useApp();
  const [scheme, setScheme] = useState("");
  const [department, setDepartment] = useState("");
  const [semester, setSemester] = useState("");
  const [selectedCode, setSelectedCode] = useState(""); // normalized code ("" = all subjects)
  const [codeInput, setCodeInput] = useState("");
  const [codeMsg, setCodeMsg] = useState("");
  const [viewerDoc, setViewerDoc] = useState<ViewerDoc | null>(null);

  /* ---------- scheme ---------- */
  const schemes = useMemo(
    () => [...new Set(MODEL_PAPER_DATABASE.map((r) => r.scheme))].sort(),
    [],
  );

  /* ---------- department / programme options for the scheme ---------- */
  const departmentOptions = useMemo(
    () => departmentOptionsFor(scheme),
    [scheme],
  );

  /* ---------- semester options for scheme + department ----------
     Generated from the verified records only — an option exists exactly when
     at least one verified paper is reachable under the selection, so no
     semester can ever display fictional results. First-year subjects remain
     reachable under every programme that offers them. */
  const semesterOptions = useMemo(() => {
    if (!scheme || !department) return [];
    const set = new Set<number>();
    for (const r of MODEL_PAPER_DATABASE) {
      if (r.scheme === scheme && isListableRecord(r) && matchesDepartment(r, department)) {
        for (const s of r.semesters) set.add(s);
      }
    }
    return [...set].sort((a, b) => a - b);
  }, [scheme, department]);

  /* ---------- subject options for scheme + department + semester ----------
     Only subjects with an actual verified model-paper PDF are offered —
     curriculum subjects without a published paper never appear as options. */
  const subjectOptions = useMemo<SubjectOption[]>(() => {
    if (!scheme || !department || !semester) return [];
    const sem = Number(semester);
    const byKey = new Map<string, SubjectOption>();
    for (const r of MODEL_PAPER_DATABASE) {
      if (
        r.scheme !== scheme ||
        !isListableRecord(r) ||
        !matchesDepartment(r, department) ||
        !r.semesters.includes(sem)
      ) continue;
      const norm = normalizeModelCode(r.subjectCode);
      if (!byKey.has(norm)) {
        byKey.set(norm, { key: norm, code: norm, displayCode: r.subjectCode, name: r.subjectName });
      }
    }
    return [...byKey.values()].sort((a, b) => a.code.localeCompare(b.code));
  }, [scheme, department, semester]);

  /* ---------- results ---------- */
  const results = useMemo(() => {
    if (!scheme || !department || !semester) return [];
    const sem = Number(semester);
    return MODEL_PAPER_DATABASE.filter(
      (r) =>
        r.scheme === scheme &&
        matchesDepartment(r, department) &&
        r.semesters.includes(sem) &&
        (!selectedCode || recordMatchesCode(r, selectedCode)),
    ).sort(
      (a, b) =>
        normalizeModelCode(a.subjectCode).localeCompare(normalizeModelCode(b.subjectCode)) ||
        (a.paperSet ?? 0) - (b.paperSet ?? 0),
    );
  }, [scheme, department, semester, selectedCode]);

  /* set badges are shown only when a subject genuinely has several documents */
  const setLabels = useMemo(() => {
    const groups = new Map<string, number>();
    for (const r of results) {
      const k = normalizeModelCode(r.subjectCode);
      groups.set(k, (groups.get(k) ?? 0) + 1);
    }
    const counters = new Map<string, number>();
    const labels = new Map<ModelPaperRecord, string | null>();
    for (const r of results) {
      const k = normalizeModelCode(r.subjectCode);
      if ((groups.get(k) ?? 0) > 1) {
        if (r.paperSet != null) labels.set(r, `Model Question Paper – Set ${r.paperSet}`);
        else {
          const n = (counters.get(k) ?? 0) + 1;
          counters.set(k, n);
          labels.set(r, `Official paper ${n}`);
        }
      } else {
        labels.set(r, null);
      }
    }
    return labels;
  }, [results]);

  const selectedOption = selectedCode
    ? subjectOptions.find((o) => o.code === selectedCode) ?? null
    : null;

  /* scheme-wide subject-code index: every code/alias the scheme's verified
     records publish — typing a complete code jumps straight to its programme,
     semester and subject */
  const schemeCodeIndex = useMemo(() => {
    const map = new Map<string, CodeHit>();
    for (const r of MODEL_PAPER_DATABASE) {
      if (r.scheme !== scheme || !isListableRecord(r)) continue;
      const norm = normalizeModelCode(r.subjectCode);
      const entry: CodeHit = {
        norm,
        displayCode: r.subjectCode,
        name: r.subjectName,
        department: r.departments.find((d) => d !== FIRST_YEAR) ?? null,
        semester: Math.min(...r.semesters),
      };
      if (!map.has(norm)) map.set(norm, entry);
      for (const a of r.codeAliases ?? []) {
        const an = normalizeModelCode(a);
        if (an && !map.has(an)) map.set(an, { ...entry, norm });
      }
    }
    return map;
  }, [scheme]);

  const applyCodeHit = (hit: CodeHit, typedNorm: string, activeScheme: string) => {
    const options = departmentOptionsFor(activeScheme);
    const target =
      hit.department && options.includes(hit.department) ? hit.department : (options[0] ?? "");
    if (target && target !== department) setDepartment(target);
    setSemester(String(hit.semester));
    setSelectedCode(hit.norm);
    setCodeInput(hit.displayCode);
    setCodeMsg(
      typedNorm === hit.norm
        ? ""
        : `Resolved to official VTU code ${hit.displayCode} — ${hit.name}.`,
    );
  };

  /* ---------- subject-code search, synchronised with the dropdown ---------- */
  useEffect(() => {
    const raw = codeInput.trim();
    if (!raw) return; /* message is derived empty for empty input — see visibleCodeMsg */
    const target = normalizeModelCode(raw);
    if (!target) return;
    const t = setTimeout(() => {
      if (!scheme) {
        /* no scheme chosen yet — find the code anywhere and jump to its scheme */
        const rec = MODEL_PAPER_DATABASE.find((r) => recordMatchesCode(r, target));
        if (rec) {
          setScheme(rec.scheme);
          const norm = normalizeModelCode(rec.subjectCode);
          applyCodeHit(
            {
              norm,
              displayCode: rec.subjectCode,
              name: rec.subjectName,
              department: rec.departments.find((d) => d !== FIRST_YEAR) ?? null,
              semester: Math.min(...rec.semesters),
            },
            target,
            rec.scheme,
          );
        } else {
          setCodeMsg(`No official VTU subject matches the code “${target}”.`);
        }
        return;
      }
      const hit = schemeCodeIndex.get(target);
      if (!hit) {
        setSelectedCode("");
        setCodeMsg(`No official VTU subject matches the code “${target}”.`);
        return;
      }
      if (selectedCode === hit.norm && codeInput === hit.displayCode) return;
      applyCodeHit(hit, target, scheme);
    }, 400);
    return () => clearTimeout(t);
  }, [codeInput, scheme, schemeCodeIndex, selectedCode, department]);

  /* the message only ever reflects a non-empty search field */
  const visibleCodeMsg = codeInput.trim() ? codeMsg : "";

  const submitCodeSearch = () => {
    const target = normalizeModelCode(codeInput);
    if (!target) {
      setCodeMsg("");
      return;
    }
    if (!scheme) {
      const rec = MODEL_PAPER_DATABASE.find((r) => recordMatchesCode(r, target));
      if (rec) {
        const norm = normalizeModelCode(rec.subjectCode);
        setScheme(rec.scheme);
        applyCodeHit(
          {
            norm,
            displayCode: rec.subjectCode,
            name: rec.subjectName,
            department: rec.departments.find((d) => d !== FIRST_YEAR) ?? null,
            semester: Math.min(...rec.semesters),
          },
          target,
          rec.scheme,
        );
      } else {
        setCodeMsg(`No official VTU subject matches the code “${target}”.`);
      }
      return;
    }
    const hit = schemeCodeIndex.get(target);
    if (!hit) {
      setSelectedCode("");
      setCodeMsg(`No official VTU subject matches the code “${target}”.`);
      return;
    }
    applyCodeHit(hit, target, scheme);
  };

  const onSubjectPick = (code: string) => {
    if (!session) {
      onRequireLogin?.("/?view=qp&tab=MODEL");
      return;
    }
    setSelectedCode(code);
    const opt = subjectOptions.find((o) => o.code === code);
    setCodeInput(opt ? opt.displayCode : "");
    setCodeMsg("");
  };

  const cascade = (patch: { scheme?: string; department?: string; semester?: string }) => {
    if (!session) {
      const p = new URLSearchParams({ view: "qp", tab: "MODEL" });
      if (patch.scheme) p.set("scheme", patch.scheme);
      if (patch.department) p.set("department", patch.department);
      if (patch.semester) p.set("semester", patch.semester);
      onRequireLogin?.(`/?${p.toString()}`);
      return;
    }
    if (patch.scheme !== undefined) {
      setScheme(patch.scheme);
      setDepartment("");
      setSemester("");
      setSelectedCode("");
      setCodeInput("");
      setCodeMsg("");
    } else if (patch.department !== undefined) {
      setDepartment(patch.department);
      setSemester("");
      setSelectedCode("");
      setCodeInput("");
      setCodeMsg("");
    } else if (patch.semester !== undefined) {
      setSemester(patch.semester);
      setSelectedCode("");
      setCodeInput("");
      setCodeMsg("");
    }
  };

  const resetFilters = () => cascade({ scheme: "" });

  const openPaper = (r: ModelPaperRecord) => {
    if (!session) {
      onRequireLogin?.("/?view=qp&tab=MODEL");
      return;
    }
    const setBadge = setLabels.get(r) ?? null;
    setViewerDoc({
      title: `${r.subjectCode} — ${r.subjectName}`,
      url: r.pdfUrl,
      documentType: "EXTERNAL_PDF",
      sourceName: "VTU – Official University Source",
      sourceUrl: r.pdfUrl,
      downloadAllowed: true,
      metaBadges: [
        r.scheme,
        r.semesters.length > 1 ? `Semesters ${r.semesters.join(" & ")}` : `Semester ${r.semesters[0]}`,
        ...(r.effectiveYear ? [`Effective from ${r.effectiveYear}`] : []),
        ...(setBadge ? [setBadge] : []),
      ],
      openLabel: "Open in New Tab",
    });
  };

  const hasSelection = Boolean(scheme && department && semester);
  const inputCls =
    "mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-[#467c78] focus:ring-2 focus:ring-[#467c78]/20";

  return (
    <section aria-label="Model Question Papers" className="space-y-5">
      <h2 className="font-display text-xl font-bold text-[#1f4148]">Model Question Papers</h2>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <label className="block text-sm font-medium text-[#263b3d]">
            Select Scheme
            <select
              value={scheme}
              onChange={(e) => cascade({ scheme: e.target.value })}
              className={inputCls}
              aria-label="Select Scheme"
            >
              <option value="">Select scheme</option>
              {schemes.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-medium text-[#263b3d]">
            Select Department / Programme
            <select
              value={department}
              onChange={(e) => cascade({ department: e.target.value })}
              disabled={!scheme}
              className={inputCls}
              aria-label="Select Department / Programme"
            >
              <option value="">{scheme ? "Select department" : "Choose scheme first"}</option>
              {departmentOptions.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-medium text-[#263b3d]">
            Select Semester
            <select
              value={semester}
              onChange={(e) => cascade({ semester: e.target.value })}
              disabled={!department}
              className={inputCls}
              aria-label="Select Semester"
            >
              <option value="">{department ? "Select semester" : "Choose department first"}</option>
              {semesterOptions.map((s) => (
                <option key={s} value={s}>Semester {s}</option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-medium text-[#263b3d]">
            Select Subject
            <div className="relative">
              <select
                value={selectedCode}
                onChange={(e) => onSubjectPick(e.target.value)}
                disabled={!semester}
                className={`${inputCls} pr-8`}
                aria-label="Select Subject"
              >
                <option value="">{semester ? "All subjects" : "Choose semester first"}</option>
                {subjectOptions.map((o) => (
                  <option key={o.key} value={o.code}>
                    {o.displayCode} — {o.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 bottom-3.5 h-4 w-4 text-slate-400" aria-hidden="true" />
            </div>
          </label>

          <label className="block text-sm font-medium text-[#263b3d]">
            Search Subject Code
            <div className="relative">
              <input
                value={codeInput}
                onChange={(e) => {
                  if (!session) {
                    onRequireLogin?.("/?view=qp&tab=MODEL");
                    return;
                  }
                  setCodeInput(e.target.value.toUpperCase());
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    if (!session) {
                      onRequireLogin?.("/?view=qp&tab=MODEL");
                      return;
                    }
                    submitCodeSearch();
                  }
                }}
                placeholder="e.g. BCS301"
                className={inputCls}
                aria-label="Search Subject Code"
              />
              <button
                type="button"
                onClick={() => {
                  if (!session) {
                    onRequireLogin?.("/?view=qp&tab=MODEL");
                    return;
                  }
                  submitCodeSearch();
                }}
                aria-label="Find subject from code"
                className="absolute right-1.5 top-[9px] flex h-[30px] w-[30px] items-center justify-center rounded-lg text-[#467c78] transition hover:bg-[#edf5f3]"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </label>
        </div>

        {(scheme || codeInput) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-slate-500">
              {scheme && <span className="rounded-full bg-[#e8f1ef] px-2.5 py-1 font-medium text-[#285b5a]">{scheme}</span>}
              {department && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{department}</span>}
              {semester && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">Semester {semester}</span>}
              {selectedOption && (
                <span className="rounded-full bg-[#e8f1ef] px-2.5 py-1 font-medium text-[#285b5a]">
                  {selectedOption.displayCode} · {selectedOption.name}
                </span>
              )}
              <span aria-live="polite">
                {selectedCode
                  ? `${results.length} model paper${results.length === 1 ? "" : "s"} for the selected subject`
                  : hasSelection
                    ? `${results.length} model paper${results.length === 1 ? "" : "s"} across all subjects`
                    : ""}
              </span>
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-xl border border-[#b8cfca] px-4 py-2 text-sm font-semibold text-[#1f6868] hover:bg-[#edf5f3]"
            >
              Clear all filters
            </button>
          </div>
        )}
        {visibleCodeMsg ? (
          <p className="mt-2 text-xs font-medium leading-snug text-[#b45309]" role="status">{visibleCodeMsg}</p>
        ) : null}
      </div>

      {/* ---------- results ---------- */}
      {!session ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <h4 className="font-semibold text-[#1f4148]">Sign in to access VTU Model Question Papers</h4>
          <p className="mt-1 text-sm text-slate-600">
            Select a scheme, department, semester, or subject code above to log in and open verified model papers.
          </p>
        </div>
      ) : !hasSelection && !selectedCode ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <h4 className="font-semibold text-[#1f4148]">Choose a scheme, department and semester</h4>
        </div>
      ) : results.length > 0 ? (
        <div className="max-h-[640px] overflow-y-auto pr-1 [scrollbar-width:thin] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#b8cfca] [&::-webkit-scrollbar-track]:bg-[#edf5f3]">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {results.map((r) => {
              const setLabel = setLabels.get(r) ?? null;
              const aliases = (r.codeAliases ?? []).filter(
                (a) => normalizeModelCode(a) !== normalizeModelCode(r.subjectCode),
              );
              return (
                <article
                  key={`${r.subjectCode}-${r.pdfUrl}-${r.paperSet ?? "x"}`}
                  className="flex flex-col rounded-2xl border border-[#d5e2df] bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-[#e8f1ef] px-2.5 py-1 font-medium text-[#285b5a]">{r.scheme}</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">
                      {r.semesters.length > 1
                        ? `Semesters ${r.semesters.join(" & ")}`
                        : `Semester ${r.semesters[0]}`}
                    </span>
                    {setLabel ? (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">{setLabel}</span>
                    ) : null}
                  </div>

                  <p className="mt-3 text-sm font-semibold tracking-wide text-[#477c78]">{r.subjectCode}</p>
                  <h4 className="mt-1 text-lg font-semibold leading-snug text-[#1f4148]">{r.subjectName}</h4>
                  {r.departments.filter((d) => d !== FIRST_YEAR).length > 0 ? (
                    <p className="mt-2 text-sm text-slate-600">
                      {r.departments.filter((d) => d !== FIRST_YEAR).join(" · ")}
                    </p>
                  ) : null}

                  {r.effectiveYear ? (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#1f6868]" aria-hidden="true" />
                      Effective from {r.effectiveYear} — as stated in the official document
                    </p>
                  ) : (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#1f6868]" aria-hidden="true" />
                      Verified official VTU PDF · effective year not stated in the document
                    </p>
                  )}
                  {aliases.length > 0 ? (
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      Also listed under code{aliases.length > 1 ? "s" : ""} {aliases.join(", ")}.
                    </p>
                  ) : null}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 mt-auto">
                    <span className="text-xs text-slate-500">Source: VTU official model-paper page</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openPaper(r)}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#467c78] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#315f5c]"
                        aria-label={`View the model paper PDF for ${r.subjectCode} ${r.subjectName}`}
                      >
                        <FileText className="h-4 w-4" aria-hidden="true" />
                        View PDF
                      </button>
                      <a
                        href={r.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-lg border border-[#b8cfca] px-3.5 py-2.5 text-sm font-semibold text-[#1f6868] hover:bg-[#edf5f3]"
                        aria-label={`Open the official ${r.subjectCode} PDF in a new tab`}
                      >
                        Open in New Tab
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <h4 className="font-semibold text-[#1f4148]">{EXACT_UNAVAILABLE_TEXT}</h4>
          <a
            href={VTU_MODEL_PAPERS_PAGE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#467c78] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#315f5c]"
          >
            Check the official VTU model-paper page
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      )}

      <DocumentViewerDialog open={!!viewerDoc} onOpenChange={(o) => !o && setViewerDoc(null)} doc={viewerDoc} />
    </section>
  );
}
