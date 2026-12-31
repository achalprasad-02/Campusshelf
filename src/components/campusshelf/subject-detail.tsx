"use client";

import { useMemo, useState } from "react";
import {
  BadgeCheck,
  BookMarked,
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Layers,
  ListChecks,
  Library,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { DocumentViewerDialog, SourceBadge, VerificationBadge, type ViewerDoc } from "./ui";
import type { SubjectDetail } from "./ui";

type OfficialModule = { n: number; summary?: string; hours?: string };
type AddaModule = { n?: number; name?: string | null; description?: string | null };

function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function SubjectDetailDialog({
  subject,
  open,
  onOpenChange,
}: {
  subject: SubjectDetail | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [viewerDoc, setViewerDoc] = useState<ViewerDoc | null>(null);

  const officialModules = useMemo(() => parseJsonArray<OfficialModule>(subject?.modulesJson), [subject]);
  const addaModules = useMemo(() => parseJsonArray<AddaModule>(subject?.addaModulesJson), [subject]);
  const textbooks = useMemo(() => parseJsonArray<string>(subject?.textbooksJson), [subject]);
  const references = useMemo(() => parseJsonArray<string>(subject?.referencesJson), [subject]);
  const clos = useMemo(() => parseJsonArray<string>(subject?.cloJson), [subject]);

  if (!subject) return null;
  const syllabusUrl = subject.syllabusPdfUrl || null;
  const syllabusIsPdf = !!syllabusUrl && syllabusUrl.toLowerCase().endsWith(".pdf");
  const syllabusDoc: ViewerDoc | null = syllabusUrl
    ? {
        title: `${subject.name}${subject.code ? ` (${subject.code})` : ""} — Official VTU Syllabus`,
        url: syllabusUrl,
        documentType: syllabusIsPdf ? "EXTERNAL_PDF" : "EXTERNAL_PAGE",
        sourceName: subject.syllabusSourceName || subject.sourceName || "VTU – Official University Source",
        sourceUrl: syllabusUrl,
        downloadAllowed: syllabusIsPdf, // official public documents — downloading for personal academic use is permitted
      }
    : null;

  const hasChips = subject.credits != null || subject.cieMarks != null || subject.hoursText || subject.courseType || subject.courseCategory;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto cs-scroll-teal">
          <DialogHeader>
            <div className="flex flex-wrap items-start gap-2 pr-6">
              <div className="min-w-0 flex-1">
                <DialogTitle className="font-display text-lg leading-snug text-ink">{subject.name}</DialogTitle>
                <DialogDescription className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {subject.code ? (
                    <Badge variant="outline" className="border-teal-action/30 bg-teal-tint text-[11px] font-semibold text-teal-deep">
                      {subject.code}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="border-coral/40 bg-coral-tint text-[11px] text-coral-deep">Code not published</Badge>
                  )}
                  <Badge variant="outline" className="border-teal-deep/20 bg-aqua text-[11px] text-teal-deep">{subject.scheme}</Badge>
                  {subject.department ? (
                    <Badge variant="outline" className="border-border bg-muted text-[11px] text-muted-foreground">
                      {subject.department.code} · Semester {subject.semester}
                    </Badge>
                  ) : null}
                  {subject.alsoOfferedTo ? (
                    <Badge variant="outline" className="border-border bg-muted text-[11px] text-muted-foreground">
                      Also offered to: {subject.alsoOfferedTo.split(",").join(", ")}
                    </Badge>
                  ) : null}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-5">
            {/* provenance */}
            <div className="flex flex-wrap items-center gap-1.5">
              <SourceBadge sourceName={subject.sourceName} />
              <VerificationBadge status={subject.verificationStatus} />
            </div>

            {/* course structure chips */}
            {hasChips ? (
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-teal-deep/10 bg-aqua/60 p-3">
                {subject.courseCategory ? (
                  <Badge variant="outline" className="border-teal-deep/25 bg-panel text-[11px] font-semibold text-teal-deep" title="Course classification from the official VTU scheme (Professional Core Course, Integrated, Elective, etc.)">
                    {subject.courseCategory}
                  </Badge>
                ) : null}
                {subject.courseType ? (
                  <Badge variant="outline" className="border-teal-deep/25 bg-panel text-[11px] text-teal-deep">
                    {subject.courseType === "INTEGRATED" ? "Integrated (Theory + Practical)" : subject.courseType === "LABORATORY" ? "Laboratory" : "Theory"}
                  </Badge>
                ) : null}
                {subject.credits != null ? (
                  <span className="text-xs text-ink-soft"><strong className="text-ink">{subject.credits}</strong> credits</span>
                ) : (
                  <span className="text-xs text-ink-soft">Credits: Not published in scheme extract</span>
                )}
                {subject.cieMarks != null || subject.seeMarks != null ? (
                  <span className="text-xs text-ink-soft">CIE {subject.cieMarks ?? "—"} · SEE {subject.seeMarks ?? "—"}</span>
                ) : null}
                {subject.hoursText ? (
                  <span className="text-xs text-ink-soft">Hours/week: {subject.hoursText}</span>
                ) : null}
              </div>
            ) : null}

            {/* syllabus */}
            <section className="rounded-lg border border-teal-deep/10 bg-panel p-4" aria-label="Syllabus document">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                <FileText className="h-4 w-4 text-teal-action" /> Syllabus
              </p>
              {syllabusDoc ? (
                <div className="mt-2.5 space-y-2">
                  <p className="text-xs leading-relaxed text-ink-soft">
                    Official VTU scheme/syllabus document (link verified). Source: {subject.syllabusSourceName || subject.sourceName || "VTU – Official University Source"}.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      className="bg-teal-action text-white hover:bg-teal-action-dark"
                      onClick={() => setViewerDoc(syllabusDoc)}
                    >
                      <BookOpen className="h-3.5 w-3.5" /> View Syllabus
                    </Button>
                    <Button variant="outline" size="sm" className="border-teal-action/40 text-teal-action" asChild>
                      <a href={syllabusUrl!} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" /> Open Official PDF
                      </a>
                    </Button>
                    {syllabusIsPdf ? (
                      <Button variant="outline" size="sm" className="border-teal-action/40 text-teal-action" asChild>
                        <a href={`/api/reader/proxy?url=${encodeURIComponent(syllabusUrl!)}`} download target="_blank" rel="noreferrer">
                          <Download className="h-3.5 w-3.5" /> Download
                        </a>
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-xs leading-relaxed text-ink-soft">
                  A direct syllabus document for this course is not available in the verified sources yet. Module structure below (where shown) comes from the labelled community source.
                </p>
              )}
            </section>

            {/* modules */}
            <section aria-label="Module details">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Layers className="h-4 w-4 text-teal-action" /> Modules
              </p>
              {officialModules.length > 0 ? (
                <div className="mt-2 space-y-2">
                  <p className="text-[11px] text-ink-soft">Extracted from the official VTU syllabus document.</p>
                  <ol className="space-y-2">
                    {officialModules.map((m) => (
                      <li key={m.n} className="rounded-lg border border-teal-deep/10 bg-panel p-3">
                        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-teal-tint text-xs font-bold text-teal-deep">{m.n}</span>
                          Module {m.n}
                          {m.hours ? <span className="text-[11px] font-normal text-ink-soft">({m.hours})</span> : null}
                        </p>
                        {m.summary ? <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{m.summary}</p> : null}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : addaModules.length > 0 ? (
                <div className="mt-2 space-y-2">
                  <p className="text-[11px] leading-snug text-ink-soft">
                    Module outline shared on VTU Adda (independent academic resource — not an official VTU publication). For the authoritative syllabus, use the official document link above.
                  </p>
                  <ol className="space-y-2">
                    {addaModules.map((m, i) => (
                      <li key={m.n ?? i} className="rounded-lg border border-coral/20 bg-coral-tint/40 p-3">
                        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-coral-tint text-xs font-bold text-coral-deep">{m.n ?? i + 1}</span>
                          {m.name ? m.name : `Module ${m.n ?? i + 1}`}
                        </p>
                        {m.description ? <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{m.description}</p> : null}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <p className="mt-2 rounded-lg border border-dashed border-teal-deep/20 bg-aqua/50 p-3 text-xs leading-relaxed text-ink-soft">
                  Module-wise content is not yet extracted for this course — VTU publishes semesters 3–8 as scheme tables, and the module outline on the community source is empty for this subject. Refer to the official scheme PDF for the detailed syllabus.
                </p>
              )}
            </section>

            {/* course objectives */}
            {clos.length > 0 ? (
              <section aria-label="Course learning objectives">
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <ListChecks className="h-4 w-4 text-teal-action" /> Course Objectives
                </p>
                <ul className="mt-2 space-y-1.5">
                  {clos.map((c, i) => (
                    <li key={i} className="text-xs leading-relaxed text-ink-soft">• {c}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            {/* textbooks & references */}
            {textbooks.length > 0 || references.length > 0 ? (
              <section aria-label="Prescribed books">
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <BookMarked className="h-4 w-4 text-teal-action" /> Prescribed Books (from the official syllabus)
                </p>
                {textbooks.length > 0 ? (
                  <div className="mt-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">Textbooks</p>
                    <ul className="mt-1.5 space-y-1.5">
                      {textbooks.map((t, i) => (
                        <li key={i} className="rounded-md border border-teal-deep/10 bg-panel px-3 py-2 text-xs leading-relaxed text-ink-soft">{t}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {references.length > 0 ? (
                  <div className="mt-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">Reference Books</p>
                    <ul className="mt-1.5 space-y-1.5">
                      {references.map((t, i) => (
                        <li key={i} className="rounded-md border border-teal-deep/10 bg-panel px-3 py-2 text-xs leading-relaxed text-ink-soft">{t}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-soft">
                  <Library className="h-3 w-3" /> Shelf copies of many of these titles are searchable in the catalogue on the left.
                </p>
              </section>
            ) : null}

            {!hasChips && !syllabusDoc && officialModules.length === 0 && addaModules.length === 0 && textbooks.length === 0 ? (
              <div className="rounded-lg border border-dashed border-teal-deep/20 bg-aqua/50 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <BadgeCheck className="h-4 w-4 text-teal-action" /> Verified course record
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
                  The subject code, title, semester and scheme are verified against official VTU records. Extended syllabus details (credits, modules, book lists) are not yet available from the verified sources — they will appear here once extracted. Nothing on this page is filled in with estimated data.
                </p>
              </div>
            ) : null}
          </div>

          <DialogFooter className="items-center justify-between gap-2 border-t pt-3">
            <span className="flex items-center gap-1.5 text-[11px] text-ink-soft">
              <GraduationCap className="h-3.5 w-3.5" /> Verified VTU academic record
            </span>
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DocumentViewerDialog open={!!viewerDoc} onOpenChange={(o) => !o && setViewerDoc(null)} doc={viewerDoc} />
    </>
  );
}
