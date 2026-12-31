"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export type View =
  | { name: "landing" }
  | { name: "explore" }
  | { name: "book"; bookId: string }
  | { name: "digital" }
  | { name: "qp"; tab?: "MODEL" | "FINAL" }
  | { name: "projects" }
  | { name: "knowledge" }
  | { name: "about" }
  | { name: "notifications" }
  | { name: "auth"; mode: "login" | "register" | "forgot" | "reset"; resetToken?: string; reason?: string; returnTo?: string }
  | { name: "student"; tab?: string }
  | { name: "librarian"; tab?: string }
  | { name: "admin"; tab?: string };

export type SessionUser = {
  id: string;
  loginId: string;
  email: string;
  name: string;
  role: "STUDENT" | "LIBRARIAN" | "ADMIN";
  usn?: string;
  departmentCode?: string;
  departmentName?: string;
  departmentId?: string;
  semester?: number;
};

type NavOptions = { url?: string; mode?: "push" | "replace" };

type AppContextValue = {
  view: View;
  navigate: (view: View, opts?: NavOptions) => void;
  goBack: (fallback: View) => void;
  syncUrl: (query: string) => void;
  session: SessionUser | null;
  unread: number;
  authLoading: boolean;
  refreshSession: () => Promise<void>;
  setUnread: (n: number) => void;
  logout: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

/* ---------------- URL <-> view helpers ----------------
   The whole catalogue state (department, subject, search, page) lives in the
   URL so a book can be opened and later returned to the exact same filtered
   results — via the back arrow AND the browser Back button.
   All URL writes go through the Next.js router (scroll disabled) so the
   framework's own history entries stay consistent with the address bar. */

function paramsForView(view: View): string {
  const p = new URLSearchParams();
  switch (view.name) {
    case "landing":
      break;
    case "book":
      p.set("view", "book");
      p.set("id", view.bookId);
      break;
    case "qp":
      p.set("view", "qp");
      if (view.tab) p.set("tab", view.tab);
      break;
    case "auth":
      p.set("view", "auth");
      p.set("mode", view.mode);
      if (view.resetToken) p.set("resetToken", view.resetToken);
      if (view.reason) p.set("reason", view.reason);
      if (view.returnTo) p.set("returnTo", view.returnTo);
      break;
    case "student":
      p.set("view", "student");
      if (view.tab) p.set("tab", view.tab);
      break;
    case "librarian":
      p.set("view", "librarian");
      if (view.tab) p.set("tab", view.tab);
      break;
    case "admin":
      p.set("view", "admin");
      if (view.tab) p.set("tab", view.tab);
      break;
    default:
      p.set("view", view.name);
      break;
  }
  const s = p.toString();
  return s ? `/?${s}` : "/";
}

function viewFromUrl(): View {
  const params = new URLSearchParams(window.location.search);
  switch (params.get("view")) {
    case "book": {
      const id = params.get("id");
      return id ? { name: "book", bookId: id } : { name: "landing" };
    }
    case "explore":
      return { name: "explore" };
    case "digital":
      return { name: "digital" };
    case "qp": {
      const tab = params.get("tab");
      return {
        name: "qp",
        tab: tab === "FINAL" ? "FINAL" : tab === "MODEL" ? "MODEL" : undefined,
      };
    }
    case "projects":
      return { name: "projects" };
    case "knowledge":
      return { name: "knowledge" };
    case "about":
      return { name: "about" };
    case "notifications":
      return { name: "notifications" };
    case "auth": {
      const mode = params.get("mode");
      if (mode === "login" || mode === "register" || mode === "forgot" || mode === "reset") {
        return {
          name: "auth",
          mode,
          resetToken: params.get("resetToken") ?? undefined,
          reason: params.get("reason") ?? undefined,
          returnTo: params.get("returnTo") ?? undefined,
        };
      }
      return { name: "landing" };
    }
    case "student":
      return { name: "student", tab: params.get("tab") ?? undefined };
    case "librarian":
      return { name: "librarian", tab: params.get("tab") ?? undefined };
    case "admin":
      return { name: "admin", tab: params.get("tab") ?? undefined };
    default:
      return { name: "landing" };
  }
}

/* Set on every history pop so views can tell a Back/Forward restoration
   apart from a fresh mount (module-level: same tab, same JS realm). */
let popNavigated = false;

/* Pure read for render-time initialisation — StrictMode may call it twice. */
export function peekPopNavigation(): boolean {
  return popNavigated;
}

export function clearPopNavigation(): void {
  popNavigated = false;
}

export function resolveReturnView(returnTo: string | undefined): View | null {
  if (!returnTo) return null;
  const trimmed = returnTo.trim();
  // Only allow safe relative same-origin query routes starting with "/?" or "/"
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  try {
    const u = new URL(trimmed, "https://campusshelf.local");
    const v = u.searchParams.get("view");
    if (v === "qp") {
      const tab = u.searchParams.get("tab");
      return {
        name: "qp",
        tab: tab === "FINAL" ? "FINAL" : tab === "MODEL" ? "MODEL" : undefined,
      };
    }
    if (v === "digital") return { name: "digital" };
    if (v === "explore") return { name: "explore" };
    if (v === "projects") return { name: "projects" };
    if (v === "knowledge") return { name: "knowledge" };
    if (v === "about") return { name: "about" };
    if (v === "notifications") return { name: "notifications" };
    if (v === "book") {
      const id = u.searchParams.get("id");
      return id ? { name: "book", bookId: id } : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  /* always start on the landing view so SSR and hydration agree; the URL
     (deep link to a book or a filtered catalogue) is resolved client-side */
  const [view, setView] = useState<View>({ name: "landing" });
  const [session, setSession] = useState<SessionUser | null>(null);
  const [unread, setUnread] = useState(0);
  const [authLoading, setAuthLoading] = useState(true);
  const router = useRouter();
  const viewRef = useRef<View>({ name: "landing" });
  /* how many in-app history entries the SPA has pushed in this tab — used by
     goBack to decide between real history navigation and a safe fallback */
  const navPushCount = useRef(0);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  /* honour deep links (?view=book&id=…, ?view=explore&department=…) once */
  useEffect(() => {
    const initial = viewFromUrl();
    if (initial.name !== "landing") setView(initial);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      const data = await res.json();
      setSession(data.user ?? null);
      setUnread(data.unread ?? 0);
    } catch {
      setSession(null);
      setUnread(0);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const navigate = useCallback(
    (next: View, opts?: NavOptions) => {
      const current = viewRef.current;
      let url: string | null;
      let mode: "push" | "replace";
      if (opts?.url !== undefined) {
        /* caller supplied the exact query (e.g. a book opened from the
           catalogue with its full return state) */
        url = opts.url ? `/?${opts.url}` : "/";
        mode = opts.mode ?? "push";
      } else if (next.name === current.name && next.name !== "book" && paramsForView(next) === paramsForView(current)) {
        /* staying inside the same view & sub-route — it owns its own URL */
        url = null;
        mode = "replace";
      } else {
        url = paramsForView(next);
        mode = "push";
      }
      if (url !== null) {
        const go = mode === "push" ? router.push : router.replace;
        if (mode === "push") navPushCount.current += 1;
        void go(url, { scroll: false });
      }
      setView(next);
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    },
    [router],
  );

  /* Real Back navigation for internal pages: walk the browser history the app
     pushed (filters, scroll position and view state are restored through the
     framework's own history entries); when this tab has no in-app history
     (direct deep link, fresh load) fall back to the supplied safe view. */
  const goBack = useCallback(
    (fallback: View) => {
      if (typeof window !== "undefined" && navPushCount.current > 0 && window.history.length > 1) {
        navPushCount.current -= 1;
        window.history.back();
      } else {
        navigate(fallback);
      }
    },
    [navigate],
  );

  /* Explore Books mirrors its filter state into the address bar. This must
     NOT go through router.replace — a Next.js soft navigation would remount
     the catalogue (losing scroll position) on every filter change. Raw
     replaceState keeps the entry same-document; if a later history pop
     restores the entry, the view recovers via the session blob (see
     Explore's readReturnState), never from this URL. */
  const syncUrl = useCallback((query: string) => {
    window.history.replaceState({ cs: "explore" }, "", query ? `/?${query}` : "/");
  }, []);

  /* browser Back / Forward — return from a book to the filtered catalogue.
     Next.js reconciles the popped URL against its own cached tree, so views
     restore state from sessionStorage (see Explore) rather than the URL. */
  useEffect(() => {
    const onPop = () => {
      popNavigated = true;
      const next = viewFromUrl();
      if (next.name === "book") {
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      }
      if (
        next.name === "explore" ||
        next.name === "digital" ||
        next.name === "qp" ||
        next.name === "projects" ||
        next.name === "book" ||
        next.name === "student" ||
        next.name === "librarian" ||
        next.name === "admin" ||
        next.name === "notifications"
      ) {
        void refreshSession();
      }
      setView(next);
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        void refreshSession();
      }
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [refreshSession]);

  const logout = useCallback(async () => {
    const res = await fetch("/api/auth/logout", { method: "POST" });
    if (!res.ok) {
      toast.error("Could not sign out right now. Please try again.");
      throw new Error("Logout failed");
    }
    try {
      localStorage.removeItem("cs_recent_books");
      localStorage.removeItem("cs_recent_resources");
      sessionStorage.removeItem("cs_nav_from_explore");
      sessionStorage.removeItem("cs_explore_state");
      sessionStorage.removeItem("cs_explore_scroll");
    } catch {
      // ignore storage errors
    }
    setSession(null);
    setUnread(0);
    void router.replace("/", { scroll: false });
    setView({ name: "landing" });
    router.refresh();
    toast.success("You have been signed out successfully.");
  }, [router]);

  return (
    <AppContext.Provider
      value={{ view, navigate, goBack, syncUrl, session, unread, authLoading, refreshSession, setUnread, logout }}
    >
      {children}
    </AppContext.Provider>
  );
}
