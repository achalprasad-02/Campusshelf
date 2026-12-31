# Task 6-f — AdminPortal + Notifications views (work record)

## Status: COMPLETE

## Files written (only these two, stubs fully replaced)

### 1. `src/components/campusshelf/views/AdminPortal.tsx`
Default export `AdminPortal({ initialTab?: string })` (initialTab validated against known tabs, falls back to "overview").

Shell: dark navy sidebar (`bg-sidebar`, `w-60`, sticky `top-16`, `cs-scroll-dark`) with `Logo variant="light"` + "Admin Portal" gold caption, sidebar footer with session initials/name/loginId and "Back to library" button. Mobile: sticky dark chip bar (`md:hidden`, horizontal scroll). Content on `bg-ivory p-4 sm:p-6` with per-tab kicker/title/description.

Tabs:
- **overview** — `GET system/stats`; 5 StatCards (Total users navy w/ "S students · L librarians · A admins" hint; Book titles gold w/ copies hint; Active loans bluegrey; Digital resources sage; Audit entries terracotta); "Demo data — fictional records" caption; Quick links card (4 outline buttons switching tabs).
- **users** — `GET users?role=&query=` with role Select (ALL/STUDENT/LIBRARIAN/ADMIN) + 350ms debounced search Input. Sticky-header table (ID mono, Name + "(you)" gold tag on self row w/ bg-gold/5, Email, RoleBadge [STUDENT outline / LIBRARIAN gold tint / ADMIN navy solid], Dept/Sem, Active loans, status dot sage/terracotta, Actions DropdownMenu): Set role via `DropdownMenuSub` (PATCH `users/:id` {role}, disabled for self/current role), Activate/Deactivate (PATCH {active}, disabled for self), Reset password Dialog (min 6 chars → POST `users/:id/reset-password`), Delete ConfirmDialog destructive (DELETE `users/:id`; server loan-block error surfaced via toast). "Create staff account" Dialog (name, loginId, email, role Select LIBRARIAN/ADMIN, password min 6) → POST `users`.
- **departments** — `lg:grid-cols-2`. Left card: `GET departments` rows (navy code chip, counts books/subjects/students, edit Dialog PUT `departments/:id` {name}, delete ConfirmDialog). "Add department" Dialog POST `departments`. Right card: `GET subjects?departmentId=` with department Select filter (incl. "All departments"); rows (bluegrey code chip, Semester badge, counts books/resources/papers), Edit Dialog (name, semester 1-8) PUT `subjects/:id`, Delete ConfirmDialog, "Add subject" Dialog (code, name, departmentId Select, semester Select) POST `subjects`.
- **settings** — `GET settings`; `SettingsForm` child component initialized from server data (no setState-in-effect — ESLint react-hooks/set-state-in-effect rule). 6 labelled number Inputs (borrowLimit, loanDays, maxRenewals, reservationLimit, reservationHoldDays, finePerDay) each with helper text, Switch `exchangeEnabled`, Save → PUT `settings` + toast, gold info note "Changes apply to new transactions immediately…".
- **audit** — `GET audit-logs?limit=` (state `limit`, starts 100), "Load more" (+100, hidden when exhausted or limit >= 200 cap), sticky-header table in `max-h-96 cs-scroll` (Time via fmtDateTime, Actor name + role badge or "System", mono action Badge, Detail), EmptyState + skeletons + ErrorBox.

All list sections have loading skeleton / ErrorBox / EmptyState; all mutations via `runMutation` with toasts.

### 2. `src/components/campusshelf/views/Notifications.tsx`
Default export, no props. `SectionTitle` + "Mark all read" Button (POST `notifications/read-all` → refetch; disabled when all read). `max-w-3xl` list in `max-h-[70vh] overflow-y-auto cs-scroll` card: icon circle per type (SUCCESS sage CheckCircle2, WARNING/DUE_APPROACHING gold AlertTriangle, OVERDUE terracotta AlarmClock, INFO bluegrey Bell, unknown→INFO fallback), unread rows `bg-gold/5` + gold dot + gold left border (`border-l-2 border-l-gold`), click-to-read (POST `notifications/:id/read` → refetch, guarded by busyId), fmtDateTime. Syncs `setUnread` from response so navbar badge stays correct. Skeletons / ErrorBox / EmptyState ("You're all caught up") all present.

## API notes / mismatches found
- All endpoints matched the contract exactly (users, departments, subjects, settings, audit-logs, system/stats, notifications). No shape changes needed.
- `audit-logs` items: `user` is included with select {name, role, loginId}; typed as nullable and rendered "System" as a safe fallback.
- `system/stats` returns flat `stats` object incl. `copies`, `logs` — used for hints.
- Server blocks DELETE on users with active loans and on departments/subjects with linked records — error messages surface through `runMutation` toasts as required.

## Verification
- `bunx tsc --noEmit | grep "views/(AdminPortal|Notifications)"` → **clean (no output)**.
- Remaining tsc errors are outside my scope: app.tsx lines for StudentDashboard/LibrarianPortal stubs (other agents' files, they don't accept `initialTab` yet) and pre-existing examples/skills errors.
- `bunx eslint` on both files → **0 problems**.
- No other files touched; no dev server started; no dev.log reads.
