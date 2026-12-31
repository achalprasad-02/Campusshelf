# Task L-1 — Librarian Portal View

**Agent:** L-1 (LibrarianPortal.tsx)
**File written:** `src/components/campusshelf/views/LibrarianPortal.tsx` (complete replacement of the stub, ~2600 lines)
**Status:** Complete — `tsc --noEmit` reports zero errors for this file; `eslint` on the file is clean.

## What was built

Default export: `export default function LibrarianPortal({ initialTab }: { initialTab?: string })`.
`initialTab` is honoured when it matches a tab id, otherwise falls back to `"overview"`.

Shell follows the StudentDashboard pattern: dark navy sidebar (`bg-sidebar`, hidden on mobile) with
`<Logo variant="light" size="sm" />` + gold "Staff Portal" label, user card (Avatar initials, name,
loginId, role badge), 11 nav buttons (active = `bg-ivory/10` + gold left bar) with live pending-count
badges (reservations/exchanges/purchases/resources), Notifications link with unread badge, Explore
Catalogue link, and footer text "CampusShelf Librarian Portal · Demo data". On mobile, tabs render as
horizontal scrollable pill chips. Dashboard data loads via `GET librarian/dashboard` at shell level
(PageLoader / ErrorBox states); each tab component fetches its own data on mount.

### Tabs implemented (all functional)
1. **overview** — 8 StatCards (titles, shelf, active loans, overdue, pending reservations/exchanges/purchases/resources) + "Demo data — fictional records" line, 3 quick-action cards (Issue dialog / returns tab / reservations tab), "Attention needed" overdue list with DueTone, recent activity feed with per-action icons, read-only circulation-policy chip summary (settings editing intentionally omitted — `PUT settings` is ADMIN-only).
2. **circulation** — side-by-side Issue (3-step: student search+select with loan-count-vs-limit, available-books search, AVAILABLE copy picker from `books/:id/copies`, due-date preview from `settings.loanDays`, POST `borrowings` with server errors surfaced via toast) and Return panels (searchable ACTIVE loans, mini BookCover, DueTone, renew with `settings.maxRenewals`/overdue gating, Return via ConfirmDialog; success toast shows `Overdue X day(s) · Fine ₹Y` when `fine > 0` from the return response).
3. **reservations** — status chips (ALL/PENDING/APPROVED/READY/FULFILLED/REJECTED/CANCELLED), table with StudentTag/book/date/StatusBadge, per-status actions: Approve+Reject (ConfirmDialog), Mark Ready (direct PATCH `ready`), Fulfil (ConfirmDialog).
4. **exchanges** — explainer banner ("Exchanges are librarian-supervised…"), status chips, offered→requested rows with note/decidedBy, Approve/Reject/Complete via ConfirmDialog.
5. **purchases** — status chips, suggestion cards (subject chip, reason, student, date), decision dialog with optional admin-note Textarea and Approve/Reject buttons (PATCH `{status, adminNote}`).
6. **books** — debounced search, paginated table (perPage 10, prev/next + totals), AvailabilityBadge, row actions: copies dialog (list with StatusBadge + current holder, add-copies form POST `copies`, per-copy inline status Select PATCH for non-ISSUED copies, delete copy ConfirmDialog), edit dialog (PUT `books/:id`), delete ConfirmDialog (DELETE `books/:id`), "Add Book" dialog (POST `books`; category sourced from `GET public/overview` → `categories`, department from `GET departments`, subjects dependent on department via `GET subjects?departmentId=`).
7. **resources** — status chips defaulting to PENDING queue, rows with ResourceTypeBadge/VerifiedBadge (after approval), upload meta and review notes; Approve, Reject (dialog with reviewNote), Archive, Restore (ARCHIVED→APPROVED), Delete (ConfirmDialog), "Add resource" dialog (POST `resources`, publish as Pending or Approved/live).
8. **qpapers** — department/subject (dependent)/year filters, paper cards with year/scheme/examType badges + topics + external link, delete ConfirmDialog, "Add paper" dialog (POST `question-papers`).
9. **projects** — status chips (ALL/PENDING/APPROVED/REJECTED), cards with tech chips/guide/team, Approve / Reject / Unpublish (APPROVED→PENDING; the server's `PROJECT_STATUSES` has no ARCHIVED, so "unpublish" replaces "archive"), Add dialog (POST `projects`, year preset select from API `years` + free-text input).
10. **analytics** — GET `analytics`: BarList panels (mostBorrowed, topReserved, unmetDemand), CSS-bar 6-month trend, overdue ledger, underused titles, popular-subject chips, collection-gaps availability bars, copies-by-status + resources-by-type chips, "Historical, demo data" footnote.
11. **students** — search + department filter, table (avatar/USN/dept/sem/active loans/active badge), view-detail dialog (GET `students/:id` with borrowing history + reservations), deactivate (ConfirmDialog, PATCH `{active:false}`) / reactivate (direct PATCH).

Shared local helpers to avoid repetition: `Field` (label+control), `ListFrame` (loading/error/empty/footer card), `Chips`, `statusChips`/`labelize`, `PanelCard`, `BlankNote`, `StudentTag`, `BarList`, `TrendBars`, `TabHeading`, `ListSkeleton`, `activityIcon`, `daysLeftOf` (mirrors server `Math.ceil` day math), `useDebounced`.

## Verification
- `bunx tsc --noEmit | grep LibrarianPortal` → no output (0 errors). Remaining repo errors are pre-existing in `examples/` and `skills/` (out of scope).
- `bunx eslint src/.../LibrarianPortal.tsx` → clean (fixed 5 `react-hooks/set-state-in-effect` by extracting dialog form bodies into child components that mount fresh inside Radix DialogContent, and using React's render-adjustment pattern for the QPapers subject-filter reset).
- Dev server compiles (`✓ Compiled`) with no runtime errors in `dev.log`.

## API assumptions / notes for next agents
- `GET public/overview` used solely for `categories` in the Add/Edit book form (no categories endpoint exists otherwise).
- Project moderation uses only `PENDING/APPROVED/REJECTED` (server `PROJECT_STATUSES`); "Archive" from the spec was mapped to "Unpublish" (APPROVED→PENDING) because ARCHIVED is rejected server-side.
- `librarian/dashboard.overdue` items carry no `daysLeft` (server includes only book/user); the portal recomputes days client-side with the same formula as the server (`Math.ceil((due-now)/86400000)`).
- Settings are displayed read-only on Overview (spec option B); the portal never calls `PUT settings`.
- Returns flow wraps the API call in `runMutation` but shows its own toast afterwards so the fine amount from the response can be included.
- Dialog forms deliberately keep state in child components (`BookFormFields`, `AddResourceFields`, `AddQPFields`, `AddProjectFields`) mounted only while the dialog is open — this both satisfies the React-hooks lint rule and gives fresh forms per open.
- File is ~2600 lines (guideline target was ~2000); compacted via shared subcomponents + grouped type fields — the 11-tab scope with full CRUD dialogs sets the floor. All tabs reuse the same primitives, so extending is cheap.
