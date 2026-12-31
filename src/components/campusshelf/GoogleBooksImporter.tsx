"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle, BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Download,
  ExternalLink, FileSpreadsheet, Info, Loader2, Plus, Search, Trash2, Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "./ui";
import type { DuplicateStatus, ExistingMatchSummary, GoogleBookCandidate, PreviewStatus } from "@/server/api/google-books";

type SelectedEntry = GoogleBookCandidate & {
  allowEdition: boolean;
};

type CsvRow = {
  rowNumber: number;
  valid: boolean;
  errors: string[];
  title: string;
  author: string;
  isbn: string | null;
  publisher: string;
  edition: string | null;
  publishedYear: string | null;
  description: string;
  shelfLocation: string;
  duplicateStatus: DuplicateStatus;
  duplicateReason: string | null;
  existingMatch: ExistingMatchSummary | null;
};

function previewLabel(status: PreviewStatus): { text: string; tone: string } {
  switch (status) {
    case "FULL_PREVIEW":
      return { text: "Full preview available", tone: "border-emerald-600/30 bg-emerald-50 text-emerald-800" };
    case "LIMITED_PREVIEW":
      return { text: "Limited preview available", tone: "border-teal-action/30 bg-teal-tint text-teal-deep" };
    case "INFO_ONLY":
      return { text: "Information page available", tone: "border-border bg-muted/60 text-muted-foreground" };
    default:
      return { text: "No preview available", tone: "border-border bg-muted/40 text-muted-foreground" };
  }
}

function dupBadge(status: DuplicateStatus): { text: string; tone: string } {
  switch (status) {
    case "EXACT_DUPLICATE":
      return { text: "Exact duplicate", tone: "border-destructive/40 bg-destructive/10 text-destructive" };
    case "DIFFERENT_EDITION":
      return { text: "Different edition", tone: "border-gold/50 bg-gold/15 text-[#7a5f14]" };
    case "POSSIBLE_DUPLICATE":
      return { text: "Possible duplicate", tone: "border-coral/50 bg-coral-tint text-coral-deep" };
    default:
      return { text: "New catalogue record", tone: "border-emerald-600/30 bg-emerald-50 text-emerald-800" };
  }
}

export default function GoogleBooksImporter({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const [modeTab, setModeTab] = useState<"google" | "csv">("google");

  // Google Books search state
  const [query, setQuery] = useState("");
  const [searchMode, setSearchMode] = useState("keywords");
  const [maxResults, setMaxResults] = useState(10);
  const [startIndex, setStartIndex] = useState(0);
  const [totalItems, setTotalItems] = useState(0);
  const [results, setResults] = useState<GoogleBookCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  // Multi-page persistent selection + Review step
  const [selectedMap, setSelectedMap] = useState<Record<string, SelectedEntry>>({});
  const [reviewOpen, setReviewOpen] = useState(false);
  const [importing, setImporting] = useState(false);

  // CSV Import state
  const [csvText, setCsvText] = useState("");
  const [csvRows, setCsvRows] = useState<CsvRow[] | null>(null);
  const [csvAllowEditions, setCsvAllowEditions] = useState(false);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvReport, setCsvReport] = useState<{
    imported: number;
    skipped: number;
    failedRows: { rowNumber: number; title: string; error: string }[];
  } | null>(null);

  const selectedList = useMemo(() => Object.values(selectedMap), [selectedMap]);

  const reviewStats = useMemo(() => {
    let newRecords = 0;
    let exactDupes = 0;
    let possibleDupes = 0;
    let diffEditions = 0;
    let incomplete = 0;
    for (const s of selectedList) {
      if (s.duplicateStatus === "NEW_RECORD") newRecords++;
      else if (s.duplicateStatus === "EXACT_DUPLICATE") exactDupes++;
      else if (s.duplicateStatus === "POSSIBLE_DUPLICATE") possibleDupes++;
      else if (s.duplicateStatus === "DIFFERENT_EDITION") diffEditions++;
      if (s.missingFields.length > 0) incomplete++;
    }
    return {
      total: selectedList.length,
      newRecords,
      exactDupes,
      possibleDupes,
      diffEditions,
      incomplete,
    };
  }, [selectedList]);

  const runSearch = async (nextStart = 0, nextMax = maxResults) => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSearchError("Enter at least 2 characters to search.");
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const data = await api<{
        totalItems: number;
        startIndex: number;
        maxResults: number;
        items: GoogleBookCandidate[];
      }>(
        `google-books/search?q=${encodeURIComponent(trimmed)}&mode=${encodeURIComponent(searchMode)}&startIndex=${nextStart}&maxResults=${nextMax}`,
      );
      setResults(data.items);
      setTotalItems(data.totalItems);
      setStartIndex(data.startIndex);
      setHasSearched(true);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setSearching(false);
    }
  };

  const toggleSelect = (item: GoogleBookCandidate) => {
    setSelectedMap((prev) => {
      if (prev[item.googleVolumeId]) {
        const copy = { ...prev };
        delete copy[item.googleVolumeId];
        return copy;
      }
      return {
        ...prev,
        [item.googleVolumeId]: {
          ...item,
          allowEdition: item.duplicateStatus === "DIFFERENT_EDITION",
        },
      };
    });
  };

  const confirmImport = async () => {
    if (selectedList.length === 0) return;
    setImporting(true);
    const payload = selectedList.map((s) => ({
      googleVolumeId: s.googleVolumeId,
      title: s.title,
      authors: s.authors,
      publisher: s.publisher,
      edition: s.edition,
      publishedYear: s.publishedYear,
      isbn13: s.isbn13,
      isbn10: s.isbn10,
      description: s.description,
      coverImage: s.coverImage,
      previewStatus: s.previewStatus,
      infoLink: s.infoLink,
      previewLink: s.previewLink,
      allowEdition: s.allowEdition,
    }));

    try {
      const res = await api<{ imported: number; skipped: number; errors: { index: number; title: string; error: string }[] }>(
        "google-books/import",
        { method: "POST", json: { items: payload } },
      );
      toast.success(`Imported ${res.imported} book(s), skipped ${res.skipped} duplicate(s).`);
      setSelectedMap({});
      setReviewOpen(false);
      onImported();
      if (hasSearched) void runSearch(startIndex, maxResults);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  const handleCsvFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result ?? ""));
      setCsvRows(null);
      setCsvReport(null);
    };
    reader.readAsText(file);
  };

  const previewCsv = async () => {
    if (!csvText.trim()) {
      toast.error("Upload or paste a CSV file first.");
      return;
    }
    setCsvBusy(true);
    setCsvReport(null);
    try {
      const res = await api<{ rows: CsvRow[] }>("google-books/csv-preview", {
        method: "POST",
        json: { csv: csvText },
      });
      setCsvRows(res.rows);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "CSV preview failed");
    } finally {
      setCsvBusy(false);
    }
  };

  const executeCsv = async () => {
    if (!csvText.trim()) return;
    setCsvBusy(true);
    try {
      const res = await api<{
        imported: number;
        skipped: number;
        failedRows: { rowNumber: number; title: string; error: string }[];
      }>("google-books/csv-import", {
        method: "POST",
        json: { csv: csvText, allowEditions: csvAllowEditions },
      });
      setCsvReport(res);
      toast.success(`CSV import: ${res.imported} imported, ${res.skipped} skipped, ${res.failedRows.length} failed`);
      onImported();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "CSV import failed");
    } finally {
      setCsvBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col overflow-hidden p-0">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="font-display text-xl text-navy">
            Import Books (Google Books &amp; CSV)
          </DialogTitle>
          <DialogDescription>
            Imports bibliographic metadata only — never creates physical copies, borrowing records, or guessed VTU course mappings.
          </DialogDescription>
          <div className="mt-2 flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={modeTab === "google" ? "default" : "outline"}
              className={modeTab === "google" ? "bg-navy text-ivory" : ""}
              onClick={() => setModeTab("google")}
            >
              <BookOpen className="mr-1.5 h-4 w-4" /> Google Books Search
            </Button>
            <Button
              type="button"
              size="sm"
              variant={modeTab === "csv" ? "default" : "outline"}
              className={modeTab === "csv" ? "bg-navy text-ivory" : ""}
              onClick={() => setModeTab("csv")}
            >
              <FileSpreadsheet className="mr-1.5 h-4 w-4" /> CSV Bulk Import
            </Button>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          {modeTab === "google" ? (
            reviewOpen ? (
              /* ---------------- Final Review Screen ---------------- */
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-navy">Review Selected Books Before Import</h3>
                  <Button variant="outline" size="sm" onClick={() => setReviewOpen(false)}>
                    <ChevronLeft className="mr-1 h-4 w-4" /> Back to Search
                  </Button>
                </div>

                {/* Review Summary Counters */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  <div className="rounded-lg border bg-card p-3">
                    <p className="text-[11px] text-muted-foreground">Total selected</p>
                    <p className="font-display text-xl font-bold text-navy">{reviewStats.total}</p>
                  </div>
                  <div className="rounded-lg border bg-emerald-50/70 p-3">
                    <p className="text-[11px] text-emerald-800">New records</p>
                    <p className="font-display text-xl font-bold text-emerald-900">{reviewStats.newRecords}</p>
                  </div>
                  <div className="rounded-lg border bg-destructive/5 p-3">
                    <p className="text-[11px] text-destructive">Exact duplicates</p>
                    <p className="font-display text-xl font-bold text-destructive">{reviewStats.exactDupes}</p>
                  </div>
                  <div className="rounded-lg border bg-coral-tint p-3">
                    <p className="text-[11px] text-coral-deep">Possible / Editions</p>
                    <p className="font-display text-xl font-bold text-coral-deep">
                      {reviewStats.possibleDupes + reviewStats.diffEditions}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-gold/10 p-3">
                    <p className="text-[11px] text-[#7a5f14]">Incomplete metadata</p>
                    <p className="font-display text-xl font-bold text-[#7a5f14]">{reviewStats.incomplete}</p>
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-lg border border-teal-action/30 bg-aqua/60 px-3 py-2 text-xs text-ink">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-action" />
                  <span>
                    Imported books are saved as <strong>Pending Classification</strong> with <strong>0 physical copies</strong>. Assign department, subject, and physical accession copies later via Book Management.
                  </span>
                </div>

                {selectedList.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">No books selected.</p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedList.map((item) => {
                      const dBadge = dupBadge(item.duplicateStatus);
                      return (
                        <div key={item.googleVolumeId} className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-start">
                          {item.coverImage ? (
                            <img src={item.coverImage} alt={item.title} className="h-20 w-14 shrink-0 rounded border object-cover" />
                          ) : (
                            <div className="flex h-20 w-14 shrink-0 items-center justify-center rounded border bg-muted text-[10px] text-muted-foreground">
                              No cover
                            </div>
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="outline" className={dBadge.tone}>{dBadge.text}</Badge>
                              {item.missingFields.length > 0 ? (
                                <Badge variant="outline" className="border-gold/50 bg-gold/10 text-[10px] text-[#7a5f14]">
                                  Missing: {item.missingFields.join(", ")}
                                </Badge>
                              ) : null}
                            </div>
                            <p className="text-sm font-bold text-navy">{item.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {item.authors} · {item.publisher}{item.publishedYear ? ` (${item.publishedYear})` : ""}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              ISBN-13: {item.isbn13 || "—"} · ISBN-10: {item.isbn10 || "—"}
                            </p>
                            {item.duplicateStatus === "DIFFERENT_EDITION" || item.duplicateStatus === "POSSIBLE_DUPLICATE" ? (
                              <label className="mt-1 flex items-center gap-2 text-xs text-navy">
                                <Switch
                                  checked={item.allowEdition}
                                  onCheckedChange={(checked) =>
                                    setSelectedMap((prev) => ({
                                      ...prev,
                                      [item.googleVolumeId]: { ...prev[item.googleVolumeId], allowEdition: checked },
                                    }))
                                  }
                                />
                                Import as separate edition (otherwise skip)
                              </label>
                            ) : null}
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="shrink-0 text-destructive"
                            aria-label={`Remove ${item.title}`}
                            onClick={() => toggleSelect(item)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* ---------------- Google Books Search & Pagination ---------------- */
              <div className="space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runSearch(0, maxResults);
                  }}
                  className="grid gap-2 sm:grid-cols-[1fr_160px_100px_auto]"
                >
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search title, author, ISBN, or subject…"
                    aria-label="Google Books search query"
                  />
                  <Select value={searchMode} onValueChange={setSearchMode}>
                    <SelectTrigger aria-label="Search operator">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="keywords">Keywords</SelectItem>
                      <SelectItem value="title">Title (intitle:)</SelectItem>
                      <SelectItem value="author">Author (inauthor:)</SelectItem>
                      <SelectItem value="isbn">ISBN (isbn:)</SelectItem>
                      <SelectItem value="subject">Subject (subject:)</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={String(maxResults)}
                    onValueChange={(v) => {
                      const next = parseInt(v, 10);
                      setMaxResults(next);
                      if (hasSearched) void runSearch(0, next);
                    }}
                  >
                    <SelectTrigger aria-label="Results per page">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="10">10 / page</SelectItem>
                      <SelectItem value="20">20 / page</SelectItem>
                      <SelectItem value="40">40 / page</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button type="submit" disabled={searching} className="bg-navy text-ivory hover:bg-navy-dark">
                    {searching ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Search className="mr-1.5 h-4 w-4" />}
                    Search
                  </Button>
                </form>

                {searchError ? (
                  <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {searchError}
                  </p>
                ) : null}

                {hasSearched ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Showing {results.length > 0 ? startIndex + 1 : 0}–{startIndex + results.length} of{" "}
                      <strong>{totalItems.toLocaleString()}</strong> Google Books results
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={searching || startIndex === 0}
                        onClick={() => void runSearch(Math.max(0, startIndex - maxResults), maxResults)}
                      >
                        <ChevronLeft className="mr-1 h-3.5 w-3.5" /> Previous
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={searching || startIndex + results.length >= totalItems || results.length === 0}
                        onClick={() => void runSearch(startIndex + maxResults, maxResults)}
                      >
                        Next <ChevronRight className="ml-1 h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ) : null}

                <div className="space-y-3">
                  {results.map((item) => {
                    const isSelected = Boolean(selectedMap[item.googleVolumeId]);
                    const pBadge = previewLabel(item.previewStatus);
                    const dBadge = dupBadge(item.duplicateStatus);
                    return (
                      <div key={item.googleVolumeId} className="rounded-xl border bg-card p-3.5 shadow-sm">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                          {item.coverImage ? (
                            <img src={item.coverImage} alt={item.title} className="h-24 w-16 shrink-0 rounded border object-cover" />
                          ) : (
                            <div className="flex h-24 w-16 shrink-0 items-center justify-center rounded border bg-muted text-[10px] text-muted-foreground">
                              No cover
                            </div>
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="outline" className={dBadge.tone}>{dBadge.text}</Badge>
                              <Badge variant="outline" className={pBadge.tone}>{pBadge.text}</Badge>
                            </div>
                            <p className="font-display text-base font-bold text-navy">{item.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {item.authors} · {item.publisher}{item.publishedYear ? ` · ${item.publishedYear}` : ""}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              ISBN-13: {item.isbn13 || "—"} · ISBN-10: {item.isbn10 || "—"}
                            </p>
                            {item.infoLink || item.previewLink ? (
                              <a
                                href={item.previewLink || item.infoLink || "#"}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-teal-action hover:underline"
                              >
                                Open Google Books {item.previewLink ? "Preview" : "Info"} <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : null}

                            {/* Side-by-side comparison for duplicates / different editions */}
                            {item.existingMatch ? (
                              <div className="mt-2 rounded-lg border border-gold/40 bg-gold/10 p-2.5 text-xs">
                                <p className="font-semibold text-[#7a5f14]">
                                  Existing CampusShelf Record: {item.existingMatch.title}
                                </p>
                                <p className="text-muted-foreground">
                                  {item.existingMatch.author} · {item.existingMatch.publisher}
                                  {item.existingMatch.publishedYear ? ` (${item.existingMatch.publishedYear})` : ""} · ISBN:{" "}
                                  {item.existingMatch.isbn || item.existingMatch.isbn10 || "—"} · Copies:{" "}
                                  {item.existingMatch.availableCopies}/{item.existingMatch.totalCopies}
                                </p>
                                {item.duplicateReason ? <p className="mt-0.5 text-[11px] text-[#7a5f14]">{item.duplicateReason}</p> : null}
                              </div>
                            ) : null}
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant={isSelected ? "secondary" : "default"}
                            className={isSelected ? "" : "bg-teal-action text-white hover:bg-teal-action-dark"}
                            onClick={() => toggleSelect(item)}
                          >
                            {isSelected ? (
                              <>
                                <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Selected
                              </>
                            ) : (
                              <>
                                <Plus className="mr-1 h-3.5 w-3.5" /> Select
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          ) : (
            /* ---------------- CSV Bulk Import Tab ---------------- */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3.5">
                <div>
                  <p className="text-sm font-semibold text-navy">CSV Catalogue Bulk Import</p>
                  <p className="text-xs text-muted-foreground">
                    Uses the same validation and duplicate detection. Invalid rows are reported without discarding valid rows.
                  </p>
                </div>
                <a
                  href="/api/google-books/csv-template"
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-medium text-navy hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" /> Download CSV Template
                </a>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="csv-upload">Upload `.csv` file</Label>
                <Input
                  id="csv-upload"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => handleCsvFile(e.target.files?.[0])}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" disabled={csvBusy || !csvText.trim()} onClick={previewCsv}>
                  <Upload className="mr-1.5 h-4 w-4" /> Validate &amp; Preview CSV
                </Button>
                <label className="flex items-center gap-2 text-xs text-navy">
                  <Switch checked={csvAllowEditions} onCheckedChange={setCsvAllowEditions} />
                  Import different editions / possible duplicates
                </label>
                {csvRows ? (
                  <Button type="button" disabled={csvBusy} className="ml-auto bg-navy text-ivory" onClick={executeCsv}>
                    {csvBusy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                    Import Valid Rows
                  </Button>
                ) : null}
              </div>

              {csvReport ? (
                <div className="space-y-2 rounded-xl border bg-card p-4 text-xs">
                  <p className="font-semibold text-navy">
                    CSV Import Result: {csvReport.imported} imported · {csvReport.skipped} skipped · {csvReport.failedRows.length} failed
                  </p>
                  {csvReport.failedRows.length > 0 ? (
                    <ul className="space-y-1 text-destructive">
                      {csvReport.failedRows.map((f) => (
                        <li key={f.rowNumber}>
                          Row {f.rowNumber} ({f.title}): {f.error}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              {csvRows ? (
                <div className="overflow-hidden rounded-xl border bg-card">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Row</TableHead>
                        <TableHead>Title &amp; Author</TableHead>
                        <TableHead>ISBN</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {csvRows.map((r) => {
                        const dBadge = dupBadge(r.duplicateStatus);
                        return (
                          <TableRow key={r.rowNumber}>
                            <TableCell className="font-mono text-xs">{r.rowNumber}</TableCell>
                            <TableCell>
                              <p className="text-xs font-semibold text-navy">{r.title || "(missing title)"}</p>
                              <p className="text-[11px] text-muted-foreground">{r.author || "(missing author)"}</p>
                            </TableCell>
                            <TableCell className="font-mono text-[11px]">{r.isbn || "—"}</TableCell>
                            <TableCell>
                              {!r.valid ? (
                                <span className="flex items-center gap-1 text-xs text-destructive">
                                  <AlertTriangle className="h-3.5 w-3.5" /> {r.errors.join("; ")}
                                </span>
                              ) : (
                                <Badge variant="outline" className={dBadge.tone}>{dBadge.text}</Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              ) : null}
            </div>
          )}
        </div>

        <DialogFooter className="flex flex-wrap items-center justify-between gap-2 border-t px-6 py-3">
          {modeTab === "google" ? (
            reviewOpen ? (
              <>
                <span className="text-xs text-muted-foreground">
                  {reviewStats.total} book(s) in review queue
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setReviewOpen(false)}>Back</Button>
                  <Button
                    className="bg-navy text-ivory hover:bg-navy-dark"
                    disabled={importing || selectedList.length === 0}
                    onClick={confirmImport}
                  >
                    {importing ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                    Confirm &amp; Import Metadata Only
                  </Button>
                </div>
              </>
            ) : (
              <>
                <span className="text-xs text-muted-foreground">
                  Selected across pages: <strong>{selectedList.length}</strong> book(s)
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
                  <Button
                    className="bg-teal-action text-white hover:bg-teal-action-dark"
                    disabled={selectedList.length === 0}
                    onClick={() => setReviewOpen(true)}
                  >
                    Review Selected ({selectedList.length})
                  </Button>
                </div>
              </>
            )
          ) : (
            <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
