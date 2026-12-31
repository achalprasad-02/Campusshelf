# CampusShelf REDESIGN CONTRACT (teal theme phase) — READ BEFORE EDITING

You are restyling + enhancing existing view components of the CampusShelf academic library SPA (Next.js 16 App Router, TypeScript strict, Tailwind 4, shadcn/ui). The app is a SINGLE PAGE app; view switching happens via React state. Read `agent-ctx/CAMPUSHELF_CONTRACT.md` for the shared-imports and API reference — everything there still applies, EXCEPT the visual design system, which is replaced by this document.

## HARD RULES
- Edit ONLY the files listed in your task. Never touch: `app.tsx`, `context.tsx`, `ui.tsx`, `globals.css`, `layout.tsx`, `page.tsx`, anything under `src/server/` or `src/app/`, `prisma/`, or views assigned to other agents.
- Every file starts with `"use client";`. Preserve all existing data fetching, endpoint calls and functionality unless your task explicitly says to change them.
- After writing, run: `cd /home/z/my-project && bunx tsc --noEmit 2>&1 | grep "views/<YourFiles>"` and fix errors in YOUR files only. Do not start dev servers, do not run global lint.
- No emojis. No fake data claims. Where a number/stat appears that comes from the demo DB, keep the "fictional demonstration data" disclaimer pattern.

## NEW DESIGN SYSTEM — Modern Teal + Mist + Coral (public site + student portal)

Palette tokens (already registered in globals.css as Tailwind colors — use them directly):

| Token | Hex | Use |
|---|---|---|
| `teal-deep` #1F4148 | primary nav & hero | dark section backgrounds: `bg-teal-deep` |
| `teal-dark` #16333A | darker teal band | nested panels on teal |
| `teal-mid` #2A565E | hover shade | borders/hovers on teal |
| `mist` #EDF3F2 | main page background | **wrap every view root in `bg-mist`** |
| `aqua` #E1ECE9 | secondary sections | alternating section bands: `bg-aqua` or `aqua-band` class |
| `teal-action` #467C78 | primary buttons | `bg-teal-action text-white hover:bg-teal-action-dark` |
| `coral` #E78F78 / `coral-deep` #C56A52 / `coral-tint` #FBEAE4 | highlights ONLY | badges, small accents, unread dots, kicker labels |
| `panel` #FAF8F4 | cards & content panels | `bg-panel` (NOT bg-white) |
| `ink` #263B3D | main text | headings `text-ink`, body `text-ink` / `text-ink-soft` |
| `teal-tint` #D9E7E4 | subtle teal wash | chips, skeleton loaders, borders `border-teal-deep/10` |

Utility classes available in globals.css: `teal-nav`, `hero-teal`, `hero-grid-teal`, `shadow-teal-soft`, `shadow-teal-lift`, `card-teal` (hover-lift panel card), `glass-teal` (frosted on dark teal), `glass-light-teal`, `ornament-coral`, `text-coral-gradient`, `text-teal-gradient`, `aqua-band`, `cs-scroll-teal`.

### Style rules
- Page background: every student-facing view root = `bg-mist`. Vary sections: mist default, `aqua-band`/`bg-aqua` for secondary bands, `bg-panel` card surfaces, deep-teal bands ONLY for page headers where it helps hierarchy.
- Page headers (inner pages): a compact band like `border-b border-teal-deep/10 bg-aqua` with kicker `text-coral-deep` + title `font-display text-ink`. Do NOT make every page identical — vary the header composition per page.
- Cards: `card-teal rounded-xl p-4/p-6` (or `rounded-xl border border-teal-deep/10 bg-panel shadow-teal-soft`).
- Primary buttons: `bg-teal-action text-white hover:bg-teal-action-dark`. Secondary: `variant="outline"` with `border-teal-action/40 text-teal-action` on light, or white-on-teal for dark bands.
- Headings: `font-display font-bold text-ink`. Secondary text: `text-ink-soft`.
- Keep shared components from `../ui` as-is: `BookCover`, `StatusBadge`, `AvailabilityBadge`, `ResourceTypeBadge`, `VerifiedBadge`, `DueTone`, `DateLine`, `EmptyState`, `PageLoader`, `ErrorBox`, `Spinner`, `ConfirmDialog` all still work and their semantic colors (sage success / terracotta warning / coral highlights) read correctly on mist/panel backgrounds. `SectionTitle` and `BookmarkButton` are ALREADY teal/coral themed — use them freely.
- Do NOT use `StatCard` in student views — build local stat tiles with `card-teal` + `text-teal-action` icon chips.
- Long lists: `max-h-96 overflow-y-auto cs-scroll-teal`. Loading skeletons: `animate-pulse bg-teal-tint/70`. Touch targets >= 44px. Responsive mobile-first (`sm:` `md:` `lg:`). All mutations wrapped in `runMutation(...)` with toasts. Destructive actions use `ConfirmDialog`.
- Demo/sample honesty: where a record is flagged `isSample: true`, render a visible small badge, e.g. `<Badge variant="outline" className="border-coral/40 bg-coral-tint text-coral-deep gap-1 text-[10px]"><FlaskConical className="h-3 w-3" /> Sample record</Badge>` (import FlaskConical from lucide-react), plus the explanation text given below.

## DATA-SHAPE UPDATES (backend already implemented)

1. `Subject` objects may now include `scheme: string` and `code: string | null`. When `code` is null (MCA courses), display "Code not published" — do NOT invent a code.
2. `DigitalResource` now includes `isSample: boolean`. For sample records: `link === ""`. Render the Open/View button as a disabled honest state: button label "Not available online" + tooltip/title "Sample record — printed copy available at the circulation desk (demo)". Real records (`isSample: false`) keep a working external link → `<a href target="_blank" rel="noopener noreferrer">` + call `api(`resources/${id}/view`, { method: "POST" })` on click.
3. `QuestionPaper` now includes `isSample: boolean`; `link` may be `""`. 
   - `link` non-empty → "View PDF" opens the official URL in a new tab (verified official VTU PDFs).
   - `link === ""` → disabled "Not available online" button + note "Archive copy available at the circulation desk (sample record)".
   - The three paper categories map to `examType`: `MODEL` → "VTU Model Question Papers" (source VTU_OFFICIAL, real links), `FINAL` → "Previous Examination Question Papers" (sample archive records), `INTERNAL` → "College Internal Question Papers" (sample records). NEVER label a model paper as a previous examination paper.
4. `StudentProject` now includes `isSample: boolean` (true for all demo projects). Show the Sample record badge and text "Clearly labelled sample records — no real student data." Guides: `guide.name` is a fictional staff demo name; render it only with the sample flag present.
5. Recently viewed (NEW endpoints):
   - `POST recently-viewed` body `{ itemType: "BOOK" | "RESOURCE" | "PAPER", itemId: string, title: string }` — call it (fire-and-forget, `.catch(() => {})`) **only when `session` exists and role is STUDENT** when the user opens a book detail / opens a resource / views a PDF.
   - `GET recently-viewed` → `{ items: [{ id, itemType, itemId, title, viewedAt }] }`.
   - `student/dashboard` now also returns `recentlyViewed: [{ id, itemType, itemId, title, viewedAt }]`.
6. `student/dashboard` response (unchanged fields plus recentlyViewed): `{ borrowed: [{ ..., daysLeft, overdue, renewals, book: { id, title, author, shelfLocation, category }, copy: { accessionNumber } }], stats: { activeLoans, returnedCount, activeReservations, pendingRequests, savedCount, unreadNotifications, overdueCount, upcomingDue }, reservations: [{ ..., queuePosition: number | null }], pendingPurchases, pendingExchanges, recommended: Resource[], recentlyViewed, settings: { borrowLimit, loanDays, maxRenewals, reservationLimit, reservationHoldDays, finePerDay, exchangeEnabled } }`. `queuePosition` is null unless a live queue exists — never display a made-up position; when null show "Queue position not available yet" or omit.
7. `public/overview` `featuredBooks` now prefers genuine covers and in-stock copies.

## DEMO ACCOUNTS
Student CS001 / password123 · Librarian LIB001 / password123 · Admin ADM001 / password123.
