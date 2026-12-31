"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Bell, BookMarked, ChevronRight, GraduationCap, LayoutDashboard, LibraryBig,
  LogOut, Menu, Newspaper, ScrollText, ShieldCheck, UserRound, FolderOpen, Info, Home,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ConfirmDialog, Logo, api, fmtDateTime, useAsyncData, type NotificationItem } from "./ui";
import { AppProvider, useApp, type View } from "./context";
import Landing from "./views/Landing";
import Explore from "./views/Explore";
import BookDetail from "./views/BookDetail";
import AuthView from "./views/Auth";
import StudentDashboard from "./views/StudentDashboard";
import LibrarianPortal from "./views/LibrarianPortal";
import AdminPortal from "./views/AdminPortal";
import DigitalLibrary from "./views/DigitalLibrary";
import QuestionPapers from "./views/QuestionPapers";
import ProjectsArchive from "./views/Projects";
import KnowledgeCorner from "./views/KnowledgeCorner";
import About from "./views/About";
import NotificationsView from "./views/Notifications";
import AssistantWidget from "./AssistantWidget";

const publicLinks: { label: string; view: View; icon: React.ReactNode }[] = [
  { label: "Home", view: { name: "landing" }, icon: <Home className="h-4 w-4" /> },
  { label: "Explore Books", view: { name: "explore" }, icon: <LibraryBig className="h-4 w-4" /> },
  { label: "Digital Library", view: { name: "digital" }, icon: <BookMarked className="h-4 w-4" /> },
  { label: "Question Papers", view: { name: "qp" }, icon: <ScrollText className="h-4 w-4" /> },
  { label: "Project Archive", view: { name: "projects" }, icon: <FolderOpen className="h-4 w-4" /> },
  { label: "News & Insights", view: { name: "knowledge" }, icon: <Newspaper className="h-4 w-4" /> },
  { label: "About", view: { name: "about" }, icon: <Info className="h-4 w-4" /> },
];

function NotificationBell() {
  const { unread, setUnread, navigate } = useApp();
  const [open, setOpen] = useState(false);
  const { data, refetch } = useAsyncData<{ items: NotificationItem[]; unread: number }>(
    () => api("notifications"),
    [open]
  );

  const items = data?.items?.slice(0, 6) ?? [];
  useEffect(() => {
    if (open && data) setUnread(data.unread);
  }, [open, data, setUnread]);

  const markAll = async () => {
    await api("notifications/read-all", { method: "POST" });
    await refetch();
    toast.success("All notifications marked as read");
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative text-mist hover:bg-white/10 hover:text-white" aria-label={`Notifications (${unread} unread)`}>
          <Bell className="h-5 w-5" />
          {unread > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[10px] font-bold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="flex items-center justify-between">
          <span>Notifications</span>
          {data && data.unread > 0 ? (
            <button className="text-xs font-medium text-coral-deep hover:text-ink" onClick={markAll}>
              Mark all read
            </button>
          ) : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">No notifications yet.</p>
        ) : (
          items.map((n) => (
            <DropdownMenuItem
              key={n.id}
              className={`flex flex-col items-start gap-0.5 py-2.5 ${!n.read ? "bg-coral-tint/60" : ""}`}
              onClick={() => {
                if (!n.read) api(`notifications/${n.id}/read`, { method: "POST" }).then(refetch);
              }}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="text-sm font-medium text-ink line-clamp-1">{n.title}</span>
                {!n.read ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-coral" /> : null}
              </span>
              <span className="line-clamp-2 text-xs text-muted-foreground">{n.message}</span>
              <span className="text-[10px] text-muted-foreground/70">{fmtDateTime(n.createdAt)}</span>
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate({ name: "notifications" })}>
          View all notifications <ChevronRight className="ml-auto h-4 w-4" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu() {
  const { session, logout, navigate } = useApp();
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  if (!session) return null;
  const initials = session.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const dashboardView: View =
    session.role === "STUDENT"
      ? { name: "student" }
      : session.role === "LIBRARIAN"
        ? { name: "librarian" }
        : { name: "admin" };
  const dashboardLabel =
    session.role === "STUDENT" ? "My Dashboard" : session.role === "LIBRARIAN" ? "Librarian Portal" : "Admin Portal";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-2 rounded-full border border-white/15 bg-white/10 py-1 pl-1 pr-2.5 transition hover:bg-white/15" aria-label="Account menu">
          <Avatar className="h-7 w-7">
            <AvatarFallback className="bg-teal-action text-[11px] font-semibold text-white">{initials}</AvatarFallback>
          </Avatar>
          <span className="hidden max-w-[110px] truncate text-sm font-medium text-mist sm:block">{session.name}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>
          <p className="text-sm font-semibold text-ink">{session.name}</p>
          <p className="text-xs text-muted-foreground">{session.loginId}</p>
          <Badge variant="outline" className="mt-1.5 border-teal-action/40 bg-teal-action/10 text-[10px] text-teal-action">
            {session.role}
          </Badge>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate(dashboardView)}>
          <LayoutDashboard className="mr-2 h-4 w-4" /> {dashboardLabel}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate({ name: "notifications" })}>
          <Bell className="mr-2 h-4 w-4" /> Notifications
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setConfirmLogoutOpen(true)} className="text-destructive focus:text-destructive">
          <LogOut className="mr-2 h-4 w-4" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
      <ConfirmDialog
        open={confirmLogoutOpen}
        onOpenChange={setConfirmLogoutOpen}
        title="Are you sure you want to sign out?"
        description="You will be signed out of your CampusShelf account and redirected to the homepage."
        confirmLabel="Sign Out"
        destructive
        onConfirm={logout}
      />
    </DropdownMenu>
  );
}

function Navbar() {
  const { session, navigate, view } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (name: string) => view.name === name;

  return (
    <header className="teal-nav sticky top-0 z-40 border-b border-white/10 shadow-[0_6px_24px_-16px_rgba(22,59,61,0.8)]">
      <div className="mx-auto flex h-[4.25rem] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <button onClick={() => navigate({ name: "landing" })} aria-label="CampusShelf home">
          <Logo variant="teal" />
        </button>

        <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Primary">
          {publicLinks.map((l) => {
            const active = isActive(l.view.name);
            return (
              <button
                key={l.label}
                onClick={() => navigate(l.view)}
                className={`group relative rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-white/10 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    : "text-mist/75 hover:bg-white/5 hover:text-white"
                }`}
              >
                {l.label}
                {active ? (
                  <span className="absolute inset-x-3 -bottom-[5px] h-[2.5px] rounded-full bg-coral" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5">
          {session ? <NotificationBell /> : null}
          {session ? (
            <UserMenu />
          ) : (
            <Button
              className="bg-teal-action text-white shadow-[0_4px_14px_-6px_rgba(0,0,0,0.5)] ring-1 ring-white/15 transition hover:bg-teal-action-dark"
              onClick={() => navigate({ name: "auth", mode: "login" })}
            >
              Login
            </Button>
          )}
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild className="lg:hidden">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Open menu"
                className="text-mist hover:bg-white/10 hover:text-white"
                suppressHydrationWarning
              >
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="teal-nav w-72 border-white/10">
              <SheetHeader>
                <SheetTitle>
                  <Logo variant="teal" size="sm" />
                </SheetTitle>
              </SheetHeader>
              <div className="mt-2 flex flex-col gap-1 px-2">
                {publicLinks.map((l) => (
                  <button
                    key={l.label}
                    onClick={() => {
                      navigate(l.view);
                      setMobileOpen(false);
                    }}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-mist/85 transition hover:bg-white/10 hover:text-white"
                  >
                    {l.icon} {l.label}
                  </button>
                ))}
                <div className="my-2 border-t border-white/10" />
                {session ? (
                  <button
                    onClick={() => {
                      setMobileOpen(false);
                      if (session.role === "STUDENT") navigate({ name: "student" });
                      else if (session.role === "LIBRARIAN") navigate({ name: "librarian" });
                      else navigate({ name: "admin" });
                    }}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-mist transition hover:bg-white/10"
                  >
                    <LayoutDashboard className="h-4 w-4" />
                    {session.role === "STUDENT" ? "My Dashboard" : session.role === "LIBRARIAN" ? "Librarian Portal" : "Admin Portal"}
                  </button>
                ) : (
                  <Button className="mt-1 bg-teal-action text-white ring-1 ring-white/15 hover:bg-teal-action-dark" onClick={() => { navigate({ name: "auth", mode: "login" }); setMobileOpen(false); }}>
                    Login
                  </Button>
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="teal-nav mt-auto border-t border-white/10 text-mist">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid items-start gap-8 md:grid-cols-2">
          <div>
            <Logo variant="teal" size="sm" />
          </div>
          <div className="md:justify-self-end">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-coral">
              <span className="h-[1.5px] w-4 bg-coral/70" aria-hidden="true" /> Contact
            </p>
            <ul className="mt-3 space-y-1.5 text-sm text-mist/80">
              <li>CampusShelf Central Library</li>
              <li>Library Help Desk, Central Library building</li>
              <li>Monday – Friday: 9:00 AM – 5:00 PM</li>
              <li>Saturday: 9:00 AM – 5:00 PM</li>
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-mist/50">
        © {new Date().getFullYear()} CampusShelf
      </div>
    </footer>
  );
}

function RoleGuard({ allowed, children, label }: { allowed: string[]; children: React.ReactNode; label: string }) {
  const { session, authLoading, navigate } = useApp();
  if (authLoading) {
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-7xl items-center justify-center px-4">
        <p className="text-sm text-muted-foreground">Checking your session…</p>
      </div>
    );
  }
  if (!session || !allowed.includes(session.role)) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center bg-mist px-4 text-center">
        <div className="rounded-2xl border border-teal-deep/10 bg-panel p-10 shadow-teal-lift">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-teal-action/30 bg-gradient-to-br from-aqua to-teal-tint">
            <ShieldCheck className="h-8 w-8 text-teal-action" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold text-ink">{label} area</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-ink-soft">
          {session
            ? `Your account role (${session.role}) does not have access to the ${label.toLowerCase()} portal.`
            : `Please sign in with a ${label.toLowerCase()} account to continue.`}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          {!session ? (
            <Button className="bg-teal-action text-white shadow-[0_4px_14px_-6px_rgba(70,124,120,0.7)] hover:bg-teal-action-dark" onClick={() => navigate({ name: "auth", mode: "login" })}>
              Sign in
            </Button>
          ) : (
            <Button variant="outline" onClick={() => navigate({ name: "landing" })}>
              Back to home
            </Button>
          )}
        </div>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

function ViewRenderer() {
  const { view } = useApp();
  switch (view.name) {
    case "landing":
      return <Landing />;
    case "explore":
      return <Explore />;
    case "book":
      return <BookDetail bookId={view.bookId} />;
    case "digital":
      return <DigitalLibrary />;
    case "qp":
      return <QuestionPapers initialTab={view.tab} />;
    case "projects":
      return <ProjectsArchive />;
    case "knowledge":
      return <KnowledgeCorner />;
    case "about":
      return <About />;
    case "notifications":
      return <NotificationsView />;
    case "auth":
      return <AuthView mode={view.mode} resetToken={view.resetToken} reason={view.reason} returnTo={view.returnTo} />;
    case "student":
      return (
        <RoleGuard allowed={["STUDENT"]} label="Student">
          <StudentDashboard initialTab={view.tab} />
        </RoleGuard>
      );
    case "librarian":
      return (
        <RoleGuard allowed={["LIBRARIAN", "ADMIN"]} label="Librarian">
          <LibrarianPortal initialTab={view.tab} />
        </RoleGuard>
      );
    case "admin":
      return (
        <RoleGuard allowed={["ADMIN"]} label="Administrator">
          <AdminPortal initialTab={view.tab} />
        </RoleGuard>
      );
    default:
      return <Landing />;
  }
}

function Shell() {
  const { session, refreshSession, view } = useApp();

  // lightweight unread + due-reminder poll while signed in
  useEffect(() => {
    if (!session) return;
    const id = setInterval(refreshSession, 60000);
    return () => clearInterval(id);
  }, [session, refreshSession]);

  const scrollToTop = useCallback(() => window.scrollTo({ top: 0 }), []);
  useEffect(() => {
    scrollToTop();
  }, [scrollToTop]);

  /* The public footer belongs on the public marketing pages only — internal
     portal tabs end naturally with their content, no repeated footer. */
  const showFooter = view.name === "landing" || view.name === "about";

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-navy focus:px-3 focus:py-1.5 focus:text-ivory">
        Skip to main content
      </a>
      <Navbar />
      <main id="main" className="flex-1">
        <ViewRenderer />
      </main>
      {showFooter ? <Footer /> : null}
      <AssistantWidget />
    </div>
  );
}

export default function CampusShelfApp() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
