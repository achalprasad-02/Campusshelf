# Task 10-d — StudentDashboard.tsx + Auth.tsx teal redesign — work record

Scope: only `src/components/campusshelf/views/StudentDashboard.tsx` and `src/components/campusshelf/views/Auth.tsx` were edited. All other files untouched.

## StudentDashboard.tsx

Full restyle to teal/mist/coral per REDESIGN_CONTRACT:

- Root wrapped in `bg-mist`; deep-teal `teal-nav` sidebar (glass-teal user card, coral active-tab indicator); new aqua-band welcome header on every tab: kicker `text-coral-deep`, "Hello, <firstName>" `font-display text-ink` title, chips for USN / department name / semester built from the `useApp()` session, plus a coral unread-alerts chip when `unread > 0`. Mobile section chips restyled teal (active = `bg-teal-action text-white`) and now carry `data-tab` so the Requests -> Exchange cross-link works on mobile too.
- Shared `StatCard` import REMOVED; local `StatTile` built from `card-teal` + `bg-teal-action/10 text-teal-action` icon chips (coral chip when overdue > 0). Tiles: Active loans (limit hint), Overdue, Reservations, Pending requests, Saved books. "Demo data — fictional records" line kept under stats (also kept in sidebar footer).
- Panels use `border-teal-deep/10 bg-panel shadow-teal-soft` with `divide-teal-deep/10`; long lists wrapped in `max-h-96 overflow-y-auto cs-scroll-teal`; skeletons `bg-teal-tint/70`; primary buttons `bg-teal-action hover:bg-teal-action-dark`; secondary outline buttons `border-teal-action/40 text-teal-action`; coral reserved for overdue badge/notes/unread indicators.

Checklist of the 10 required dashboard items:

1. Current borrowed books — overview "Current borrowed books" panel + Borrowed tab table show title, copy accession number, issue date, due date, status, renewal availability. Coral "Overdue" badge when overdue; `DueTone` for due-in days. Honest renewal eligibility chip: "Renewal available" / "Overdue — renewal blocked" / "Renewal limit reached" (computed from `overdue`, `renewals < settings.maxRenewals`). "Reserved by another student" chip is NOT rendered anywhere because that fact is not knowable from any student-visible payload. Renew button POSTs `borrowings/:id/renew` via `runMutation`, which surfaces the API error message as a toast.
2. Reservations — status badges; `queuePosition` rendered as "Queue position #N" ONLY when it is a number and status is PENDING/APPROVED; when null shows "Queue position not available yet"; omitted for decided statuses. Never invented.
3. Pending requests — new overview "Pending requests" panel lists payload `pendingPurchases` (title/author/subject, StatusBadge, submitted date, "Awaiting librarian review") and `pendingExchanges`; Requests tab keeps the full GET `purchase-requests` list with statuses.
4. Exchange — overview panel shows offered -> requested with StatusBadge and "Awaiting librarian approval"; Exchange tab keeps the full GET `exchanges` list with decided dates ("Reviewed by X on date") and "Awaiting librarian approval" on pending rows; the existing dialog still POSTs `exchanges` with offered book from current borrowings + optional searched requested book + note; the "Librarian approval required" alert is preserved (restyled teal).
5. Saved books — Wishlist tab grid from GET `saved-books`: covers, title, author, `AvailabilityBadge`, click-through to `{name:"book"}`, `BookmarkButton` remove (coral).
6. Borrowing history — History tab kept: returned loans with issue + returned dates, StatusBadge RETURNED.
7. Recently viewed (NEW) — compact list from the dashboard payload `recentlyViewed` with per-type icons (BookMarked / FileText / ScrollText) and `fmtDateTime(viewedAt)`; BOOK rows navigate to `{name:"book", bookId: itemId}`, RESOURCE rows to the digital view, PAPER rows to the qp view. Replaced the old localStorage-based recently-viewed hack (now server-tracked per contract).
8. Recently accessed academic materials — separate panel derived from `recentlyViewed` where `itemType === "RESOURCE"`, each row opens the digital library.
9. Personalised recommendations — section titled "Suggested for your subjects" (subline names the session department/semester); sample resources (`isSample` or empty link) get the FlaskConical "Sample" badge and a disabled "Not available online" chip with the circulation-desk tooltip; real resources keep the working external link + `POST resources/:id/view`.
10. Notifications — existing navigation to the notifications view preserved on desktop sidebar (coral unread count badge), mobile "Alerts (N)" chip, and the new coral header chip; list/read/mark-all remain in the dedicated Notifications view.

All mutations (renew, unsave, cancel reservation, purchase request, exchange) preserved with `runMutation` + toasts; destructive cancel still uses `ConfirmDialog`.

## Auth.tsx

- Left hero panel: `hero-teal` + `hero-grid-teal`, `Logo variant="teal"`, coral kicker, `text-coral-gradient` headline accent, `glass-teal` bullet chips with coral icons, coral demo-honesty rule.
- Right side: `bg-mist` backdrop, warm off-white `bg-panel` card with `border-teal-deep/10 shadow-teal-lift` and a coral top accent strip; teal-tint tab switcher; headings `text-ink`, sub `text-ink-soft`; all primary buttons `bg-teal-action text-white hover:bg-teal-action-dark`; error/field messages `text-coral-deep`.
- Demo credentials hint stays on the login card, restyled as a `bg-teal-tint/60` chip panel labelled "Demo account" (KeyRound icon) with password123 and the existing Student/Librarian/Admin quick-fill chips (no new staff login UI added; existing quick fills kept functional).
- All four modes preserved with identical logic/wiring: login (identifier label now "USN / Student ID" with an "email works too" hint — same `loginId` field, trim, POST `auth/login`, `refreshSession`, role-based navigate), register (same fields, same validation rules, same POST `auth/register`), forgot (same POST `auth/forgot`, demoToken copy + "Continue to reset" — token panel restyled coral-tint highlight, info panel restyled aqua), reset (token + password >= 6, POST `auth/reset`).

## Verification

- `cd /home/z/my-project && bunx tsc --noEmit 2>&1 | grep -E "views/(StudentDashboard|Auth)"` prints NOTHING (clean).
- Full tsc output contains only pre-existing out-of-scope errors: `examples/websocket/*` (missing socket.io deps), `skills/image-edit/scripts/image-edit.ts`, and `src/server/api/circulation.ts(588)` `Cannot find name 'requireEnum'` (backend file — NOT touched per hard rules; flagging it here for the backend owner).
- Scoped `bunx eslint` on the two files: no output (clean).
- Dev server log shows successful compiles, no errors from these views.
