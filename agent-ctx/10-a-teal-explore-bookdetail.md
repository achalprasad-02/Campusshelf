# Task 10-a — Redesign Explore.tsx + BookDetail.tsx (teal theme)

## Scope
Edited ONLY:
- `src/components/campusshelf/views/Explore.tsx` (full restyle + enhancements)
- `src/components/campusshelf/views/BookDetail.tsx` (full restyle + enhancements)

## Explore.tsx — what changed
- Teal/mist theme: `bg-mist` root, `aqua-band` header with coral-deep kicker ("Department-wise college catalogue") + `font-display text-ink` title via SectionTitle, `card-teal` result cards, `bg-teal-action` primary buttons, ink/ink-soft text, `cs-scroll-teal` scrolls, `bg-teal-tint/70` skeletons.
- Department-wise browsing: horizontal department tile row (7 departments from `GET departments`, with bookCount) as top-level browse layer; "All" tile resets.
- New Semester filter (static 1..8) that cascades into `GET subjects?departmentId=&semester=` (verified server `listSubjects` supports semester with/without departmentId). Changing semester resets subject.
- Subject browser block in the rail/sheet: clickable subject rows showing name, code chip OR "Code not published" (coral-tint, never invented), scheme chip (e.g. "2022 Scheme"), Sem n, book count from `_count`.
- Kept working: `campusshelf:explore-search` CustomEvent listener (verified intact), debounced query/author/ISBN, `GET books` params (query, departmentId, subjectId, categoryId, availability, author, isbn, sort, page, perPage), saved-books toggle for students, pagination, result count (`aria-live`), empty state, ErrorBox retry.
- Result cards now show: BookCover, title, author, category chip, subject-code chip (or "Code not published"), shelf location (MapPin) when present in the list payload, AvailabilityBadge (available + total).
- Mobile: filters (identical control set + subject browser) collapse into a right-side Sheet with active-filter count badge on the trigger; desktop: sticky 300px filter rail. Shared `filterControls(scope)` renderer keeps IDs unique per surface.

## BookDetail.tsx — what changed
- Teal theme: `bg-mist` root, `card-teal` main info panel, deep-teal side availability panel (`bg-teal-deep`) with glass tiles for Total / On shelf / Issued, coral-tint guest prompt, teal-action primary buttons, ink text.
- Issued count now computed as `totalCopies − availableCopies` (per contract; robust for both staff and student payloads). Details dl updated ("Shelf / rack", issued shown coral-deep when > 0).
- Per-copy status list (students): rows "Copy N" + StatusBadge from `book.copies` [{id,status}] (verified server returns this shape for students), with available/issued/total summary line.
- Reserve flow: button labelled "Reserve / Request this book"; unavailable books get ring-coral emphasis + waitlist copy; dialog headline "Request a copy — librarian will confirm" when available; success toasts explain librarian approval. POST reservations wiring + guards unchanged.
- Read Online honesty: "Physical Copy Available" chip; "Read Online" anchor ONLY when `resources` (subject-filtered, approved) contains an EBOOK with a non-empty link — opens new tab, records POST `resources/:id/view` + POST `recently-viewed` {itemType:"RESOURCE"}; otherwise muted "Publisher Access — no authorised digital copy in this demo." A physical book no longer fakes a Read Online button.
- View tracking: on mount for students, POST `recently-viewed` {itemType:"BOOK", itemId, title} once per book (ref-guarded); legacy localStorage `cs_recent_books` write kept (StudentDashboard still reads it).
- Related resources: ResourceTypeBadge + VerifiedBadge + views; `isSample` (or empty link) → visible FlaskConical "Sample record" badge, disabled "Not available online" button with circulation-desk title/tooltip + printed-copy note; real records keep working open+track buttons.
- New "Question papers for this subject" card/button → `navigate({name:"qp"})`, shows the subject's code (or name + "code not published") so students can search it there (context.tsx untouched).
- Staff management (copies dialog, edit, remove + ConfirmDialogs) fully preserved, restyled to teal; back navigation `navigate({name:"explore"})` kept.

## API/data notes
- `Subject.code` is nullable in DB but typed `string` in shared `BookSummary` (ui.tsx untouchable) — handled defensively at runtime (`code ? code : "Code not published"`).
- `scheme`/`isSample` exist in API payloads but not in shared ui.tsx types — extended via local intersection types (`SubjectInfo`, `RelatedResource`).
- Books list endpoint has no `semester` param, so the Semester filter narrows subjects via `GET subjects?semester=` (sanctioned approach); books remain filtered by the chosen subject.
- `GET books/:id` resources are capped at 6 (server `take: 6`) — more subject resources exist in the Digital Library view; not a gap, just a note.
- No gaps found in reservations/saved-books/recently-viewed endpoints for the flows implemented.

## Verification
- `bunx tsc --noEmit 2>&1 | grep -E "views/(Explore|BookDetail)"` → no output (clean). Remaining tsc errors are pre-existing in unrelated files (examples/, skills/, src/server/api/circulation.ts).
- `bunx eslint` on both files → clean.
