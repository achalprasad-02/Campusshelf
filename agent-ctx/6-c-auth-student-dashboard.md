# Task 6-c — Auth + StudentDashboard views (work record)

## Files written (complete overwrites of stubs)
1. `src/components/campusshelf/views/Auth.tsx`
   - Props `{ mode: "login" | "register" | "forgot" | "reset"; resetToken?: string }` (matches app.tsx call site).
   - Split screen: left `hero-bookshelf` panel (hidden on mobile) with Logo light, "Your Campus Library, Connected.", 3 icon bullets (ShieldCheck / BellRing / ScrollText); right white card with segmented tab switcher (Login / Register / Forgot password; none highlighted in reset mode).
   - LOGIN: loginId (label "USN / Staff ID"), password with eye toggle (aria-labels), inline destructive error from thrown Error, submit via POST `auth/login` -> `refreshSession()` -> toast `Welcome back, {name}` -> navigate by role (STUDENT/LIBRARIAN/ADMIN). Demo helper card "Demo data" with 3 quick-fill buttons (CS001/LIB001/ADM001 + password123 note).
   - REGISTER: name, usn, email, department Select (GET `departments`), semester 1..8, password/confirm with client-side inline validation; POST `auth/register` -> refreshSession -> navigate `{name:"student"}`.
   - FORGOT: POST `auth/forgot`; renders `{success, demoToken?, message}`; if demoToken, amber info box with mono token + Copy (clipboard + toast) + "Continue to reset" (hands token to reset mode); otherwise shows message box.
   - RESET: token input prefilled via prop/callback, new password (min 6), POST `auth/reset` -> success toast -> switches to login tab.

2. `src/components/campusshelf/views/StudentDashboard.tsx`
   - Props `{ initialTab?: string }` (validated against known tabs).
   - Shell: dark navy `bg-sidebar` sidebar w-60 (user block with Avatar initials/USN/dept-sem; nav: Overview, My Borrowed Books, Borrowing History, Reservations, Wishlist, My Requests, divider, Notifications with unread badge from context, Explore Catalogue); mobile collapses to horizontal scroll chip row; content on `bg-ivory`.
   - OVERVIEW: greeting + dept/sem/USN line; StatCards (Active loans navy + `Limit: {borrowLimit}`, Overdue terracotta only when >0, Reservations gold, Saved books bluegrey) + "Demo data — fictional records"; destructive Alert banner listing overdue titles when overdueCount>0; lg 2-col: "Due soon" (sorted by daysLeft, DueTone, Renew -> POST `borrowings/:id/renew` -> refetch dashboard+loans, disabled when overdue or renewals>=maxRenewals with "Return instead" helper) and "Recommended resources" (ResourceTypeBadge rows, open link fires POST `resources/:id/view`); quick actions (catalogue / digital library / suggest a purchase -> requests tab).
   - BORROWED: GET `borrowings?status=ACTIVE`; overflow-x-auto Table (Book+author+shelf, copy accession, issued, due+DueTone+est. fine, renewals x/max, Renew control, StatusBadge); policy note line; EmptyState "No active loans".
   - HISTORY: GET `borrowings?status=RETURNED` table with StatusBadge RETURNED; EmptyState.
   - RESERVATIONS: GET `reservations`; rows with StatusBadge, requestedAt, note, "Awaiting librarian review" or decidedBy/decidedAt; Cancel (ConfirmDialog) for PENDING/APPROVED -> PATCH `reservations/:id {action:"cancel"}` -> refetch; EmptyState with Browse catalogue CTA.
   - WISHLIST: GET `saved-books`; BookCover grid cards + AvailabilityBadge, BookmarkButton toggle (POST `saved-books`) -> refetch; card click -> `{name:"book", bookId}`; EmptyState.
   - REQUESTS: (a) Purchase suggestions — dialog POST `purchase-requests` (title/author/isbn?/subject/reason, inline validation), list with StatusBadge + adminNote gold box; (b) Book exchange — info Alert (librarian approval, separate from reservations); dialog with offered book Select from ACTIVE borrowings, optional requested book via debounced search (350ms) of GET `books?query=&perPage=8` with selectable results + clear, "Leave empty for a supervised return with no replacement", note; POST `exchanges`; list with offered -> requested (ArrowRight), StatusBadge, note, decidedBy info.
   - Data: dashboard fetched on mount; per-tab fetches lazy via `useAsyncData` with boolean deps so nothing extra fires on mount; all mutations via `runMutation`; loading (Skeletons/PageLoader), error (ErrorBox with retry), empty (EmptyState) everywhere.

## API notes (all matched contract; no mismatches found)
- `student/dashboard` returns `recommended: Resource[]`; typed locally as `{id,title,type,subject?,link}` subset.
- `books?query=&perPage=` used for exchange search (supported per contract).
- Renewals/limits/fine taken from dashboard `settings`.

## Typecheck
`bunx tsc --noEmit` — zero errors in `views/Auth.tsx` and `views/StudentDashboard.tsx`.
Remaining repo errors are OUT OF SCOPE: `examples/websocket/*` + `skills/image-edit/*` (pre-existing), and `src/components/campusshelf/app.tsx:424` (`AdminPortal` stub missing `initialTab` prop — owned by the AdminPortal agent; the `StudentDashboard` call site at line 418 now typechecks).

## Note for next agents
- Nothing else was modified. No emojis used; design tokens per contract (navy/ivory/gold/bluegrey/terracotta/sage, card-hover, cs-scroll).
