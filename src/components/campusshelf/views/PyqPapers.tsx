"use client";

import { useMemo, useState } from "react";
import { FileText, FolderOpen, Link2, TriangleAlert } from "lucide-react";
import { useApp } from "../context";

/*
 * Previous Year Question Papers — subject paper finder.
 *
 * Records come from the PYQ database (../data/pyqDriveDatabase.ts). The
 * "View Previous Papers" action opens the subject's stored drive_folder_url
 * directly in a new tab — no intermediate step, nothing re-hosted. Subjects
 * without a stored folder stay selectable and show the unavailable state.
 */

import {
  PYQ_DRIVE_DATABASE,
  PYQ_DEPARTMENT_OPTIONS,
  normalizePyqCode,
  type PyqDepartment,
  type PyqDriveRecord,
} from "../data/pyqDriveDatabase";

const EXACT_UNAVAILABLE_TEXT = "PYQ folder not currently available";

function recordKey(r: PyqDriveRecord): string {
  return `${r.scheme}-${r.subjectCode}-${r.subjectName}`;
}

export default function PyqPapers({
  onRequireLogin,
}: {
  onRequireLogin?: (returnTo: string) => void;
}) {
  const { session } = useApp();
  const [scheme, setScheme] = useState("");
  const [department, setDepartment] = useState<PyqDepartment | "">("");
  const [semester, setSemester] = useState<number | "">("");
  const [examYear, setExamYear] = useState<string>("");
  const [examSession, setExamSession] = useState<string>("");
  const [selectedSubject, setSelectedSubject] = useState("");
  const [subjectCode, setSubjectCode] = useState("");

  /* Schemes the database actually covers */
  const schemes = useMemo(
    () => [...new Set(PYQ_DRIVE_DATABASE.map((r) => r.scheme))].sort(),
    [],
  );

  /* 1) scheme + department → semesters on offer */
  const semesters = useMemo(
    () =>
      [...new Set(
        PYQ_DRIVE_DATABASE
          .filter(
            (r) =>
              (!scheme || r.scheme === scheme) &&
              (!department || r.departments.includes(department)),
          )
          .map((r) => r.semester),
      )].sort((a, b) => a - b),
    [scheme, department],
  );

  /* 2) + semester → examination years available */
  const examYears = useMemo(
    () =>
      [...new Set(
        PYQ_DRIVE_DATABASE
          .filter(
            (r) =>
              (!scheme || r.scheme === scheme) &&
              (!department || r.departments.includes(department)) &&
              (!semester || r.semester === semester),
          )
          .map((r) => r.examinationYear)
          .filter((y): y is number => y !== null),
      )].sort((a, b) => a - b),
    [scheme, department, semester],
  );

  /* 3) + examination year → examination sessions available */
  const examSessions = useMemo(
    () =>
      [...new Set(
        PYQ_DRIVE_DATABASE
          .filter(
            (r) =>
              (!scheme || r.scheme === scheme) &&
              (!department || r.departments.includes(department)) &&
              (!semester || r.semester === semester) &&
              (!examYear || r.examinationYear === Number(examYear)),
          )
          .map((r) => r.examinationSession)
          .filter((s): s is string => s !== null),
      )].sort(),
    [scheme, department, semester, examYear],
  );

  /* 4) Subject dropdown — narrowed by every filter chosen so far */
  const availableSubjects = useMemo(
    () =>
      PYQ_DRIVE_DATABASE.filter(
        (r) =>
          (!scheme || r.scheme === scheme) &&
          (!department || r.departments.includes(department)) &&
          (!semester || r.semester === semester) &&
          (!examYear || r.examinationYear === Number(examYear)) &&
          (!examSession || r.examinationSession === examSession),
      ).sort((a, b) => a.subjectCode.localeCompare(b.subjectCode)),
    [scheme, department, semester, examYear, examSession],
  );

  /* Final result set — every filter applies */
  const codeQuery = normalizePyqCode(subjectCode);
  const results = useMemo(
    () =>
      PYQ_DRIVE_DATABASE.filter(
        (r) =>
          (!scheme || r.scheme === scheme) &&
          (!department || r.departments.includes(department)) &&
          (!semester || r.semester === semester) &&
          (!examYear || r.examinationYear === Number(examYear)) &&
          (!examSession || r.examinationSession === examSession) &&
          (!selectedSubject || r.subjectCode === selectedSubject) &&
          (!codeQuery || normalizePyqCode(r.subjectCode) === codeQuery),
      ),
    [scheme, department, semester, examYear, examSession, selectedSubject, codeQuery],
  );

  const resetFilters = () => {
    if (!session) {
      onRequireLogin?.("/?view=qp&tab=FINAL");
      return;
    }
    setScheme("");
    setDepartment("");
    setSemester("");
    setExamYear("");
    setExamSession("");
    setSelectedSubject("");
    setSubjectCode("");
  };

  const inputCls =
    "mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-[#467c78] focus:ring-2 focus:ring-[#467c78]/20";

  return (
    <section aria-label="Previous Year Question Papers" className="space-y-5">
      <h2 className="font-display text-xl font-bold text-[#1f4148]">Previous Year Question Papers</h2>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-sm font-medium text-[#263b3d]">
            Select Scheme
            <select
              value={scheme}
              onChange={(event) => {
                if (!session) {
                  const p = new URLSearchParams({ view: "qp", tab: "FINAL" });
                  if (event.target.value) p.set("scheme", event.target.value);
                  onRequireLogin?.(`/?${p.toString()}`);
                  return;
                }
                setScheme(event.target.value);
                setDepartment("");
                setSemester("");
                setExamYear("");
                setExamSession("");
                setSelectedSubject("");
                setSubjectCode("");
              }}
              className={inputCls}
            >
              <option value="">All schemes</option>
              {schemes.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>

          <label className="block text-sm font-medium text-[#263b3d]">
            Select Department / Programme
            <select
              value={department}
              onChange={(event) => {
                if (!session) {
                  const p = new URLSearchParams({ view: "qp", tab: "FINAL" });
                  if (event.target.value) p.set("department", event.target.value);
                  onRequireLogin?.(`/?${p.toString()}`);
                  return;
                }
                setDepartment(event.target.value as PyqDepartment | "");
                setSemester("");
                setExamYear("");
                setExamSession("");
                setSelectedSubject("");
                setSubjectCode("");
              }}
              className={inputCls}
            >
              <option value="">All departments</option>
              {PYQ_DEPARTMENT_OPTIONS.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>

          <label className="block text-sm font-medium text-[#263b3d]">
            Select Semester
            <select
              value={semester}
              onChange={(event) => {
                if (!session) {
                  onRequireLogin?.("/?view=qp&tab=FINAL");
                  return;
                }
                setSemester(event.target.value ? Number(event.target.value) : "");
                setExamYear("");
                setExamSession("");
                setSelectedSubject("");
                setSubjectCode("");
              }}
              className={inputCls}
            >
              <option value="">All semesters</option>
              {semesters.map((item) => <option key={item} value={item}>Semester {item}</option>)}
            </select>
          </label>

          {examYears.length > 0 && (
            <label className="block text-sm font-medium text-[#263b3d]">
              Examination Year
              <select
                value={examYear}
                onChange={(event) => {
                  if (!session) {
                    onRequireLogin?.("/?view=qp&tab=FINAL");
                    return;
                  }
                  setExamYear(event.target.value);
                  setExamSession("");
                  setSelectedSubject("");
                  setSubjectCode("");
                }}
                className={inputCls}
              >
                <option value="">All examination years</option>
                {examYears.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
          )}

          {examSessions.length > 0 && (
            <label className="block text-sm font-medium text-[#263b3d]">
              Examination Session
              <select
                value={examSession}
                onChange={(event) => {
                  if (!session) {
                    onRequireLogin?.("/?view=qp&tab=FINAL");
                    return;
                  }
                  setExamSession(event.target.value);
                  setSelectedSubject("");
                  setSubjectCode("");
                }}
                className={inputCls}
              >
                <option value="">All sessions</option>
                {examSessions.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
          )}

          <label className="block text-sm font-medium text-[#263b3d]">
            Select Subject
            <select
              value={selectedSubject}
              onChange={(event) => {
                if (!session) {
                  onRequireLogin?.("/?view=qp&tab=FINAL");
                  return;
                }
                setSelectedSubject(event.target.value);
              }}
              className={inputCls}
            >
              <option value="">All subjects</option>
              {availableSubjects.map((r) => (
                <option key={recordKey(r)} value={r.subjectCode}>
                  {r.subjectCode} — {r.subjectName}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <label className="flex-1 text-sm font-medium text-[#263b3d]">
            Search Subject Code
            <input
              value={subjectCode}
              onChange={(event) => {
                if (!session) {
                  onRequireLogin?.("/?view=qp&tab=FINAL");
                  return;
                }
                setSubjectCode(event.target.value);
              }}
              placeholder="Example: BCS303"
              className={inputCls}
            />
          </label>
          <div className="flex items-end">
            <button
              type="button"
              onClick={resetFilters}
              className="w-full rounded-xl border border-[#b8cfca] px-4 py-3 text-sm font-semibold text-[#1f6868] hover:bg-[#edf5f3] sm:w-auto"
            >
              Clear filters
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold text-[#1f4148]">Available papers</h3>
        <span className="text-sm text-slate-500">{results.length} subject {results.length === 1 ? "match" : "matches"}</span>
      </div>

      {!session ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <h4 className="font-semibold text-[#1f4148]">Sign in to access Previous Year Question Papers</h4>
          <p className="mt-1 text-sm text-slate-600">
            Select a scheme, department, semester, examination year, or subject above to log in and open verified PYQ folders.
          </p>
        </div>
      ) : results.length > 0 ? (
        <div className="max-h-[640px] overflow-y-auto pr-1 [scrollbar-width:thin] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#b8cfca] [&::-webkit-scrollbar-track]:bg-[#edf5f3]">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {results.map((r) => {
              const hasFolder =
                Boolean(r.drive_folder_url) &&
                r.verificationStatus !== "NEEDS_VERIFICATION" &&
                r.verificationStatus !== "NOT_AVAILABLE";
              return (
                <article key={recordKey(r)} className="flex flex-col rounded-2xl border border-[#d5e2df] bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-[#e8f1ef] px-2.5 py-1 font-medium text-[#285b5a]">{r.scheme}</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">Semester {r.semester}</span>
                    {r.examinationYear !== null && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">Exam year {r.examinationYear}</span>
                    )}
                    {r.examinationSession !== null && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{r.examinationSession}</span>
                    )}
                  </div>
                  <p className="mt-3 text-sm font-semibold tracking-wide text-[#477c78]">{r.subjectCode}</p>
                  <h4 className="mt-1 text-lg font-semibold text-[#1f4148]">{r.subjectName}</h4>
                  <p className="mt-2 text-sm text-slate-600">
                    {r.departments.filter((d) => d !== "First Year").join(" · ")}
                  </p>

                  {!hasFolder && (
                    <p className="mt-2 flex items-start gap-1.5 text-xs leading-5 text-slate-500">
                      {r.verificationStatus === "NEEDS_VERIFICATION" ? (
                        <>
                          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                          <span>{EXACT_UNAVAILABLE_TEXT}</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                          <span>{EXACT_UNAVAILABLE_TEXT}</span>
                        </>
                      )}
                    </p>
                  )}

                  {r.driveFiles.length > 0 && (
                    <ul className="mt-3 space-y-1.5">
                      {r.driveFiles.map((file) => (
                        <li key={file.url}>
                          <a
                            href={file.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex max-w-full items-center gap-1.5 truncate text-xs font-medium text-[#1f6868] hover:underline"
                          >
                            <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{file.name || "Question paper"}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-auto flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                    {hasFolder && r.drive_folder_url ? (
                      <a
                        href={r.drive_folder_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-lg bg-[#467c78] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#315f5c]"
                        aria-label={`View previous papers for ${r.subjectCode} ${r.subjectName}`}
                      >
                        <FolderOpen className="h-4 w-4" aria-hidden="true" />
                        View Previous Papers
                      </a>
                    ) : (
                      <span
                        className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-400"
                        aria-disabled="true"
                      >
                        <FolderOpen className="h-4 w-4" aria-hidden="true" />
                        {EXACT_UNAVAILABLE_TEXT}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <h4 className="font-semibold text-[#1f4148]">No matching question papers</h4>
          <p className="mt-2 text-sm text-slate-500">Try adjusting the filters to find your subject.</p>
        </div>
      )}
    </section>
  );
}
