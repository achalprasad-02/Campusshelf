# CampusShelf — Frontend View Contract (READ THIS FIRST)

You are building view components for the CampusShelf academic library SPA (Next.js 16 App Router, TypeScript, Tailwind 4, shadcn/ui). The app is a SINGLE PAGE app: `src/app/page.tsx` renders `src/components/campusshelf/app.tsx` which switches views via React state. API routes live under `/api/*` (already fully working — do NOT create new API routes).

## YOUR SCOPE
- You write ONLY the files listed in your task prompt. Never edit shared files (`app.tsx`, `context.tsx`, `ui.tsx`, `globals.css`, `layout.tsx`, `page.tsx`, anything under `src/server/` or `src/app/api/`).
- Replace the stub file(s) assigned to you completely.
- Every file starts with `"use client";`
- Use TypeScript strictly. After writing, run `cd /home/z/my-project && bunx tsc --noEmit 2>&1 | grep "src/components/campusshelf/views"` and fix errors in YOUR files only.
- Do NOT start the dev server, do NOT run lint on the whole project, do NOT read/modify dev.log.

## AVAILABLE SHARED IMPORTS

### from `"../context"` (path from views folder)
```ts
import { useApp } from "../context";
const { view, navigate, session, unread, authLoading, refreshSession, setUnread, logout } = useApp();
```
- `session`: `null | { id, loginId, email, name, role: "STUDENT"|"LIBRARIAN"|"ADMIN", usn?, departmentCode?, departmentName?, departmentId?, semester? }`
- `navigate({ name: "explore" })` — view names: `"landing" | "explore" | {name:"book", bookId} | "digital" | "qp" | "projects" | "about" | "corner" | "notifications" | {name:"auth", mode:"login"|"register"|"forgot"|"reset", resetToken?} | {name:"student", tab?} | {name:"librarian", tab?} | {name:"admin", tab?}`
- `refreshSession()` re-fetches /api/auth/me (call after login/register).

### from `"../ui"`
```ts
api<T>(path, { json?, method? })   // fetch helper, base /api/, throws Error(server error message)
useAsyncData<T>(fetcher, deps)     // returns { data, loading, error, refetch, reload, setData }
runMutation(fn, successMsg?)       // toast-wrapped mutation, returns boolean
fmtDate(d) fmtDateTime(d)          // "12 Mar 2025" / "12 Mar 2025, 3:05 PM"
dueLabel(dueDate, daysLeft)        // { text, tone: "danger"|"warn"|"ok" }
types: BookSummary, Resource, NotificationItem
<Logo variant="dark"|"light" size="sm"|"md"|"lg" />
<BookCover book={{title, author}} className="aspect-[3/4] w-full" />  // deterministic gradient cover
<StatusBadge status="PENDING" />   // colored status pill
<AvailabilityBadge available={3} total={5} />
<ResourceTypeBadge type="NOTES" /> // NOTES, EBOOK, PDF, PPT, LAB_MANUAL, QUESTION_PAPER, REFERENCE_LINK, PROJECT_DOC, JOURNAL
<VerifiedBadge verifier="Name" />
<StatCard icon={<BookOpen/>} label="..." value={123} hint="..." tone="navy"|"gold"|"sage"|"terracotta"|"bluegrey" />
<EmptyState icon={<Inbox/>} title="..." hint="..." action={<Button/>} />
<Spinner /> <PageLoader label="..." /> <ErrorBox message="..." onRetry={fn} />
<SectionTitle kicker="..." title="..." description="..." align="left"|"center" />
<ConfirmDialog open onOpenChange title description confirmLabel destructive onConfirm />
<DueTone text="Due in 3 days" tone="ok" />
<DateLine>{fmtDate(x)}</DateLine>
<BookmarkButton saved={bool} onClick={fn} />
```

### shadcn components available at `@/components/ui/...`
button, input, textarea, select, label, card, badge, table, tabs, dialog, sheet, alert-dialog, dropdown-menu, popover, separator, skeleton, switch, checkbox, scroll-area, avatar, progress, accordion, alert, radio-group, tooltip. Toasts: `import { toast } from "sonner"`.

### lucide-react icons
Use lucide-react for all icons. Import only icons that exist in lucide-react.

## API ENDPOINTS (all return JSON; errors return `{ error: string }`)

### Auth
- `POST auth/login` `{loginId, password}` → `{user}` (loginId = USN, LIB001, ADM001 or email)
- `POST auth/register` `{name, usn, email, departmentId, semester, password, confirmPassword}` → `{user}` (auto-login, STUDENT only)
- `POST auth/logout`
- `GET auth/me` → `{user|null, unread}`
- `POST auth/forgot` `{identifier}` → `{success, demoToken?, message}`
- `POST auth/reset` `{token, newPassword}` → `{success, message}`

### Public / reference data
- `GET public/overview` → `{demoNotice, stats:{bookCount,copyCount,resourceCount,deptCount,studentCount,projectCount,paperCount}, departments:[{id,code,name,bookCount,subjectCount}], categories:[{id,name,bookCount}], featuredBooks: BookSummary[]}`
- `GET departments` → `{items:[{id,code,name,bookCount,subjectCount,studentCount,subjects:[{id,code,name,semester}]}]}`
- `GET subjects?departmentId=&semester=` → `{items:[{id,code,name,semester,department:{code,name},_count:{books,resources,questionPapers}}]}`
- `GET search?query=` → `{query, books:BookSummary[], resources:Resource[], papers:[{id,title,year,subject:{code,name},department:{code}}], projects:[{id,title,technologies,department:{code}}]}`

### Books
- `GET books?query=&departmentId=&categoryId=&subjectId=&availability=available|unavailable&sort=title|title_desc|author|newest|availability&page=&perPage=` → `{items:BookSummary[], total, page, perPage, totalPages}`
- `GET books/:id` → `{book:{...BookSummary, description, copies?:[{id,accessionNumber,status,conditionNote}] (staff only)}, saved:boolean, myReservation:{status}|null, resources:Resource[]}`
- `POST books` `{title, author, isbn, publisher, description, categoryId, subjectId?, departmentId?, shelfLocation, edition?, copies}` (staff)
- `PUT books/:id` `{...any of title, author, publisher, shelfLocation, edition, description, categoryId, subjectId, departmentId}` (staff)
- `DELETE books/:id` (staff; fails with helpful error if copies issued)
- `GET books/:id/copies` → `{book:{id,title}, copies:[{id,accessionNumber,status,conditionNote,borrowings:[{user:{name,loginId}}]}]}` (staff)
- `POST copies` `{bookId, count}` (staff)
- `PATCH copies/:id` `{status: AVAILABLE|RESERVED|DAMAGED|LOST, conditionNote?}` (staff; cannot change ISSUED copies)
- `DELETE copies/:id` (staff)

### Reservations
- `GET reservations?status=` → mine (student) or all (staff). items: `{id, status, note, requestedAt, decidedAt, book:{id,title,author,isbn,shelfLocation}, user:{id,name,loginId,email,studentProfile:{usn}}, decidedBy:{name}}`
- `POST reservations` `{bookId, note?}` (student)
- `PATCH reservations/:id` `{action:"approve"|"reject"|"ready"|"fulfil"|"cancel"}` — staff for first four; students may `"cancel"` their own PENDING/APPROVED

### Borrowings
- `GET borrowings?status=ACTIVE|RETURNED|ALL&overdue=1` → mine (student) or all (staff). items: `{id, issueDate, dueDate, returnDate, status, renewals, daysLeft, overdue, estimatedFine, book:{id,title,author,isbn,shelfLocation,category:{name}}, copy:{accessionNumber}, user:{id,name,loginId,email,studentProfile:{usn}}, issuedBy:{name}}`
- `POST borrowings` `{userId, copyId, dueDays?}` (staff) → issues book; server errors if limit reached / overdue / copy unavailable / student already holds title
- `POST borrowings/:id/return` (staff) → `{borrowing, overdueDays, fine}`
- `POST borrowings/:id/renew` (student own, or staff)

### Wishlist
- `GET saved-books` → `{items:[{id, createdAt, book: BookSummary}]}` (student)
- `POST saved-books` `{bookId}` → `{saved:boolean}` (toggle)

### Purchase suggestions
- `GET purchase-requests?status=` → `{items:[{id,title,author,isbn,subject,reason,status,adminNote,createdAt,decidedAt,user:{name,loginId,email,studentProfile:{usn}},decidedBy:{name}}]}`
- `POST purchase-requests` `{title, author, isbn?, subject, reason}` (student)
- `PATCH purchase-requests/:id` `{status:"APPROVED"|"REJECTED", adminNote?}` (staff)

### Exchanges
- `GET exchanges?status=` → `{items:[{id,note,status,createdAt,decidedAt,offeredBook:{id,title,author,isbn},requestedBook?:{id,title,author,isbn}|null,user:{...},decidedBy:{name}}]}`
- `POST exchanges` `{offeredBookId, requestedBookId?, note?}` (student; must currently hold offered book; one open request at a time)
- `PATCH exchanges/:id` `{action:"approve"|"reject"|"complete"}` (staff)

### Notifications
- `GET notifications` → `{items:NotificationItem[], unread}` (creates due-date reminders for students)
- `POST notifications/:id/read`, `POST notifications/read-all`

### Dashboards
- `GET student/dashboard` → `{borrowed:[{...borrowing, daysLeft, overdue}], stats:{activeLoans,returnedCount,activeReservations,pendingRequests,savedCount,unreadNotifications,overdueCount,upcomingDue}, reservations:[], pendingPurchases:[], pendingExchanges:[], recommended:Resource[], settings:{borrowLimit,loanDays,maxRenewals,reservationLimit,reservationHoldDays,finePerDay,exchangeEnabled}}`
- `GET librarian/dashboard` → `{stats:{totalBooks,totalCopies,availableCopies,issuedCopies,damagedLost,activeLoans,overdueCount,dueSoon,pendingReservations,pendingExchanges,pendingPurchases,pendingResources,studentCount}, overdue:[borrowing items], recentActivity:[{id,action,detail,createdAt,user:{name,role}}], settings}`

### Digital resources
- `GET resources?departmentId=&subjectId=&type=&semester=&query=&status=` → public/students see APPROVED only; staff may pass status=PENDING etc. items: Resource[]
- `POST resources` `{title, description, type, departmentId, semester, subjectId?, module?, link, status?: "PENDING"|"APPROVED"}` (staff)
- `PATCH resources/:id` `{title?, description?, module?, link?, status?: "APPROVED"|"REJECTED"|"ARCHIVED", reviewNote?}` (staff; notifies uploader)
- `DELETE resources/:id` (staff), `POST resources/:id/view`

### Question papers
- `GET question-papers?departmentId=&subjectId=&year=&scheme=&examType=&semester=` → `{items:[{id,title,year,scheme,examType,topics,link,subject:{code,name},department:{code,name},semester}]}`
- `GET question-papers/analysis?subjectId=` → `{subject, papers, topicFrequency:[{topic,count,years:[]}], yearCoverage:[{year,count}], disclaimer}`
- `POST question-papers` `{subjectId, year, scheme, examType:"FINAL"|"MODEL"|"INTERNAL", topics:"a,b,c", link}` (staff)
- `DELETE question-papers/:id` (staff)

### Projects
- `GET projects?departmentId=&academicYear=&query=&status=` → public/students see APPROVED; `{items:[{id,title,abstract,academicYear,technologies,teamMembers,link,status,department:{code,name},guide:{name}}], years:[...]}`
- `POST projects` `{title, abstract, departmentId, academicYear, technologies, teamMembers?, link?, status?}` (staff)
- `PATCH projects/:id` `{status?, link?}` (staff), `DELETE projects/:id` (staff)

### Students (staff)
- `GET students?query=&departmentId=` → `{items:[{id,loginId,name,email,active,usn,semester,departmentCode,departmentName,activeLoans}]}`
- `GET students/:id` → `{student:{...}, borrowings:[], reservations:[]}`
- `PATCH students/:id` `{active:boolean}` (staff)

### Admin only
- `GET users?role=&query=` → `{items:[{id,loginId,name,email,role,active,createdAt,usn,department,semester,activeLoans}]}`
- `POST users` `{loginId, email, name, role:"LIBRARIAN"|"ADMIN", password}` (create staff accounts)
- `PATCH users/:id` `{active?, role?, name?}` (cannot touch own account)
- `DELETE users/:id` (blocked if active loans)
- `POST users/:id/reset-password` `{newPassword}`
- `POST departments` `{code, name}`; `PUT departments/:id` `{name}`; `DELETE departments/:id` (blocked if linked records)
- `POST subjects` `{code, name, departmentId, semester}`; `PUT subjects/:id` `{name?, semester?}`; `DELETE subjects/:id`
- `GET settings` (staff) → `{settings:{borrowLimit,loanDays,maxRenewals,reservationLimit,reservationHoldDays,finePerDay,exchangeEnabled}}`
- `PUT settings` `{borrowLimit?, loanDays?, maxRenewals?, reservationLimit?, reservationHoldDays?, finePerDay?, exchangeEnabled?}` (admin)
- `GET analytics` (staff) → `{mostBorrowed:[{count,book:{id,title,author,availableCopies}}], topReserved:[...], unmetDemand:[...], overdue:[{book:{title},user:{name,loginId},dueDate}], underused:[{title,author,category:{name}}], popularSubjects:[{subject,count}], collectionGaps:[{name,books,available}], resourcesByType:[{type,_count:{type}}], copiesByStatus:[{status,_count:{status}}], recentIssuesCount, trend:[{month,issues}]}`
- `GET audit-logs?limit=` → `{items:[{id,action,detail,createdAt,user:{name,role,loginId}}]}`
- `GET system/stats` → `{stats:{users,students,librarians,admins,books,copies,borrowings,activeLoans,reservations,resources,projects,papers,logs}}`

## DESIGN SYSTEM (SUPERSEDED — READ THIS FIRST)
> **NOTE (teal redesign phase):** The navy/gold design system below applies ONLY to the Librarian Portal and Admin Portal views, which are intentionally kept unchanged. All public-website and student-facing views now follow the **Modern Teal + Mist + Coral** system documented in `agent-ctx/REDESIGN_CONTRACT.md`. When working on student-facing views, follow REDESIGN_CONTRACT.md; do not restyle staff portal views.

- Palette: deep navy `bg-navy text-ivory`, ivory page background (already global), muted gold accents `bg-gold/15 text-[#7a5f14]` / `text-gold-soft`, soft blue-grey `text-bluegrey bg-bluegrey-tint`, white cards `bg-card border-border`. NEVER indigo/violet/bright colors.
- Headings: `font-display font-bold text-navy`. Body text-sm text-muted-foreground.
- Cards: `rounded-xl border bg-card shadow-sm` + `card-hover` class for hoverable ones; content padding p-4 or p-6; grids gap-4 or gap-6.
- Every list section needs loading (skeletons or PageLoader), error (ErrorBox), and empty (EmptyState) states.
- All mutations wrapped in `runMutation(...)` with toasts; destructive actions additionally use ConfirmDialog.
- Responsive: mobile-first; `sm:` `md:` `lg:` prefixes; touch targets >= 44px; tables wrap in overflow-x-auto.
- Long lists: `max-h-96 overflow-y-auto cs-scroll`.
- Dashboard shells: dark navy sidebar (`bg-sidebar text-sidebar-foreground`) with `cs-scroll-dark` + light content on `bg-ivory`.
- Accessible: semantic tags (section/main), aria-labels on icon buttons, keyboard-friendly buttons.
- No emojis. Subtle transitions only (card-hover / fade-in-up classes exist).
- Where stats appear, add small line "Demo data — fictional records" in text-muted-foreground.

## DEMO ACCOUNTS (for hints/empty states, optional)
Student CS001 / password123 · Librarian LIB001 / password123 · Admin ADM001 / password123.
