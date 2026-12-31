"use client";

import { useState } from "react";
import {
  Check, Copy, Eye, EyeOff, GraduationCap, LibraryBig, Loader2, ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, useAsyncData } from "../ui";
import { resolveReturnView, useApp, type SessionUser } from "../context";

type AuthMode = "login" | "register" | "forgot" | "reset";
type DemoRole = "STUDENT" | "LIBRARIAN" | "ADMIN";
type DemoAccount = { role: DemoRole; loginId: string };

type Department = { id: string; code: string; name: string };

const TAB_LABELS: { id: "login" | "register" | "forgot"; label: string }[] = [
  { id: "login", label: "Login" },
  { id: "register", label: "Register" },
  { id: "forgot", label: "Forgot password" },
];

/* ---------------- Compact role-based demo account cards ---------------- */

const DEMO_META: Record<DemoRole, { icon: React.ReactNode; label: string; button: string }> = {
  STUDENT: {
    icon: <GraduationCap className="h-6 w-6 text-teal-action" />,
    label: "Student Demo",
    button: "Enter Student Dashboard",
  },
  LIBRARIAN: {
    icon: <LibraryBig className="h-6 w-6 text-teal-deep" />,
    label: "Librarian Demo",
    button: "Enter Librarian Dashboard",
  },
  ADMIN: {
    icon: <ShieldCheck className="h-6 w-6 text-coral-deep" />,
    label: "Admin Demo",
    button: "Enter Admin Dashboard",
  },
};

const DEMO_TILE: Record<DemoRole, string> = {
  STUDENT: "border border-teal-action/25 bg-gradient-to-br from-aqua to-teal-tint",
  LIBRARIAN: "border border-teal-deep/20 bg-gradient-to-br from-teal-tint to-aqua",
  ADMIN: "border border-coral/30 bg-gradient-to-br from-coral-tint to-aqua",
};

const DEMO_BUTTON: Record<DemoRole, string> = {
  STUDENT: "bg-teal-action text-white hover:bg-teal-action-dark",
  LIBRARIAN: "bg-teal-deep text-mist hover:bg-teal-deep/90",
  ADMIN: "bg-coral-deep text-white hover:bg-coral-deep/90",
};

function DemoAccountsSection({ accounts, returnTo }: { accounts: DemoAccount[]; returnTo?: string }) {
  const { refreshSession, navigate } = useApp();
  const [busyRole, setBusyRole] = useState<DemoRole | null>(null);
  const [roleErrors, setRoleErrors] = useState<Partial<Record<DemoRole, string>>>({});

  const enter = async (role: DemoRole) => {
    setBusyRole(role);
    setRoleErrors((e) => ({ ...e, [role]: undefined }));
    try {
      // Server-side authentication against the existing seeded demo account.
      // The role is verified in the database — never taken from the frontend.
      const res = await api<{ user: SessionUser }>("auth/demo-login", {
        method: "POST",
        json: { role },
      });
      await refreshSession();
      const viewName: "student" | "librarian" | "admin" =
        res.user.role === "STUDENT" ? "student" : res.user.role === "LIBRARIAN" ? "librarian" : "admin";
      toast.success(`Signed in to the ${DEMO_META[role].label} (${res.user.loginId})`);
      const targetView = resolveReturnView(returnTo);
      if (targetView && returnTo) {
        navigate(targetView, { url: returnTo });
      } else {
        navigate({ name: viewName });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Demo sign-in failed. Please try again.";
      setRoleErrors((e) => ({ ...e, [role]: message }));
      toast.error(message);
    } finally {
      setBusyRole(null);
    }
  };

  return (
    <section className="mt-6 w-full" aria-labelledby="demo-accounts-heading">
      <h2 id="demo-accounts-heading" className="text-center font-display text-lg font-bold text-ink sm:text-xl">
        Explore CampusShelf Demo Accounts
      </h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {accounts.map((account) => {
          const meta = DEMO_META[account.role];
          const busy = busyRole === account.role;
          const error = roleErrors[account.role];
          return (
            <article
              key={account.role}
              className="flex flex-col items-center rounded-xl border border-teal-deep/10 bg-panel p-4 text-center shadow-teal-soft transition hover:shadow-teal-lift"
            >
              <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${DEMO_TILE[account.role]}`} aria-hidden="true">
                {meta.icon}
              </span>
              <p className="mt-2.5 text-sm font-semibold text-ink">{meta.label}</p>
              <p className="mt-0.5 font-mono text-[11px] text-ink-soft">{account.loginId}</p>
              <Button
                type="button"
                disabled={busy}
                className={`mt-3 w-full text-[13px] font-medium shadow-[0_4px_14px_-6px_rgba(31,65,72,0.55)] ring-1 ring-white/15 ${DEMO_BUTTON[account.role]}`}
                onClick={() => enter(account.role)}
              >
                {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                {busy ? "Signing in…" : meta.button}
              </Button>
              {error ? (
                <p role="alert" className="mt-2 w-full rounded-lg border border-coral/40 bg-coral-tint px-2.5 py-2 text-[11px] leading-relaxed text-coral-deep">
                  {error}
                </p>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default function Auth({
  mode,
  resetToken,
  reason,
  returnTo,
}: {
  mode: AuthMode;
  resetToken?: string;
  reason?: string;
  returnTo?: string;
}) {
  const { navigate } = useApp();
  const [active, setActive] = useState<AuthMode>(mode);
  const [token, setToken] = useState(resetToken ?? "");
  const [prevMode, setPrevMode] = useState(mode);

  // Adjust state during render when the prop changes (React-recommended pattern).
  if (mode !== prevMode) {
    setPrevMode(mode);
    setActive(mode);
    if (mode === "reset") setToken(resetToken ?? "");
  }

  const switchMode = (nextMode: AuthMode) => {
    setActive(nextMode);
    navigate({ name: "auth", mode: nextMode, returnTo });
  };

  // Demo shortcuts are a demonstration-environment feature; the server decides
  // whether the section may be shown at all (hidden in production deployments).
  const { data: demoStatus } = useAsyncData<{
    enabled: boolean;
    accounts: DemoAccount[];
  }>(() => api("auth/demo-status"), []);

  const blockedMessage =
    reason === "protected"
      ? "That dashboard needs a signed-in account with the matching role. Please sign in first."
      : reason === "reauth"
        ? "Please sign in again so the server can confirm your role."
        : null;

  return (
    <div className="bg-mist px-4 py-10 sm:px-6 sm:py-14">
      <div className="mx-auto w-full max-w-5xl">
        <div className="mx-auto w-full max-w-md">
          <div className="scale-in relative overflow-hidden rounded-2xl border border-teal-deep/10 bg-panel shadow-teal-lift">
            <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-transparent via-coral to-transparent" aria-hidden="true" />
            <div className="p-6 sm:p-8">
              <div className="text-center">
                <h1 className="font-display text-2xl font-bold text-ink">Welcome to CampusShelf</h1>
                <p className="mt-1 text-sm text-ink-soft">Sign in or create your account.</p>
              </div>

              {/* tab switcher */}
              <div className="mt-5 grid grid-cols-3 gap-1 rounded-xl bg-teal-tint/70 p-1" role="tablist" aria-label="Authentication options">
                {TAB_LABELS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active === t.id || (active === "reset" && t.id === "forgot")}
                    onClick={() => switchMode(t.id)}
                    className={`rounded-lg px-2 py-2 text-xs font-medium transition sm:text-sm ${
                      active === t.id || (active === "reset" && t.id === "forgot")
                        ? "shadow-teal-soft bg-panel text-ink ring-1 ring-teal-action/30"
                        : "text-ink-soft hover:text-ink"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {blockedMessage ? (
                <p className="mt-5 flex items-start gap-2 rounded-xl border border-teal-action/30 bg-aqua px-3 py-2.5 text-xs leading-relaxed text-ink">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-action" aria-hidden="true" />
                  {blockedMessage}
                </p>
              ) : null}

              <div className="mt-5">
                {active === "login" && <LoginForm returnTo={returnTo} onForgot={() => switchMode("forgot")} onRegister={() => switchMode("register")} />}
                {active === "register" && <RegisterForm returnTo={returnTo} />}
                {active === "forgot" && <ForgotForm onContinue={(t) => { setToken(t); switchMode("reset"); }} />}
                {active === "reset" && <ResetForm initialToken={token} onDone={() => switchMode("login")} />}
              </div>
            </div>
          </div>
        </div>

        {demoStatus?.enabled ? (
          <div className="mx-auto mt-6 w-full max-w-3xl">
            <DemoAccountsSection accounts={demoStatus.accounts} returnTo={returnTo} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ============================ LOGIN ============================ */

function LoginForm({ returnTo, onForgot, onRegister }: { returnTo?: string; onForgot: () => void; onRegister: () => void }) {
  const { navigate, refreshSession } = useApp();
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!loginId.trim() || !password) {
      setError("Enter your ID and password to continue.");
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ user: SessionUser }>("auth/login", {
        method: "POST",
        json: { loginId: loginId.trim(), password },
      });
      await refreshSession();
      toast.success(`Welcome back, ${res.user.name}`);
      // The role comes from the authenticated account on the server — never from
      // a frontend selection. Return to requested page if provided, else dashboard.
      const targetView = resolveReturnView(returnTo);
      if (targetView && returnTo) {
        navigate(targetView, { url: returnTo });
      } else {
        navigate({
          name: res.user.role === "LIBRARIAN" ? "librarian" : res.user.role === "ADMIN" ? "admin" : "student",
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="login-id" className="text-ink">Student ID / USN / Staff ID / Admin ID</Label>
          <Input
            id="login-id"
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            placeholder="Enter your ID"
            autoComplete="username"
            autoFocus
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="login-password" className="text-ink">Password</Label>
          <div className="relative">
            <Input
              id="login-password"
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Hide password" : "Show password"}
              className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-ink-soft transition hover:bg-teal-tint hover:text-ink"
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {error ? <p className="text-sm font-medium text-coral-deep">{error}</p> : null}

        <Button type="submit" disabled={busy} className="w-full bg-teal-action font-medium text-white hover:bg-teal-action-dark">
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          {busy ? "Signing in…" : "Login"}
        </Button>
      </form>

      <div className="mt-4 flex items-center justify-between text-xs">
        <button type="button" className="font-medium text-teal-action underline-offset-2 hover:text-teal-action-dark hover:underline" onClick={onForgot}>
          Forgot password?
        </button>
        <button type="button" className="font-medium text-teal-action underline-offset-2 hover:text-teal-action-dark hover:underline" onClick={onRegister}>
          New student? Register
        </button>
      </div>
    </div>
  );
}

/* ============================ REGISTER ============================ */

const USN_PATTERN = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]{4,24}$/;

function RegisterForm({ returnTo }: { returnTo?: string }) {
  const { navigate, refreshSession } = useApp();
  const [form, setForm] = useState({
    name: "",
    usn: "",
    email: "",
    departmentId: "",
    semester: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: deptData, loading: deptLoading } = useAsyncData<{ items: Department[] }>(() => api("departments"), []);
  const departments = deptData?.items ?? [];

  const setField = (key: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  };

  const validate = () => {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = "Full name is required.";
    if (!form.usn.trim()) next.usn = "USN / Student ID is required.";
    else if (!USN_PATTERN.test(form.usn.trim().toUpperCase())) {
      next.usn = "Use 4-24 letters and digits with at least one of each (e.g. 1NM22CS001).";
    }
    if (!form.email.trim()) next.email = "College email is required.";
    else if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = "Enter a valid email address.";
    if (!form.departmentId) next.departmentId = "Select your department.";
    if (!form.semester) next.semester = "Select your semester.";
    if (form.password.length < 6) next.password = "Password must be at least 6 characters.";
    if (form.confirmPassword !== form.password) next.confirmPassword = "Passwords do not match.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!validate()) return;
    setBusy(true);
    try {
      const res = await api<{ user: SessionUser }>("auth/register", {
        method: "POST",
        json: {
          name: form.name.trim(),
          usn: form.usn.trim(),
          email: form.email.trim(),
          departmentId: form.departmentId,
          semester: Number(form.semester),
          password: form.password,
          confirmPassword: form.confirmPassword,
        },
      });
      await refreshSession();
      toast.success(`Welcome to CampusShelf, ${res.user.name}`);
      const targetView = resolveReturnView(returnTo);
      if (targetView && returnTo) {
        navigate(targetView, { url: returnTo });
      } else {
        navigate({ name: "student" });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const field = (key: string) => (errors[key] ? <p className="text-xs font-medium text-coral-deep">{errors[key]}</p> : null);

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <p className="rounded-xl border border-teal-deep/10 bg-aqua px-3 py-2 text-[11px] leading-relaxed text-ink">
        Only students can register publicly. Librarian and admin accounts are created through authorised
        administrative account management.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="reg-name" className="text-ink">Full Name</Label>
        <Input id="reg-name" value={form.name} onChange={(e) => setField("name", e.target.value)} placeholder="Your full name" autoComplete="name" />
        {field("name")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="reg-usn" className="text-ink">USN / Student ID</Label>
          <Input id="reg-usn" value={form.usn} onChange={(e) => setField("usn", e.target.value)} placeholder="e.g. 1AB22CS001" />
          {field("usn")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reg-email" className="text-ink">College Email</Label>
          <Input id="reg-email" type="email" value={form.email} onChange={(e) => setField("email", e.target.value)} placeholder="you@college.edu" autoComplete="email" />
          {field("email")}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="reg-dept" className="text-ink">Department</Label>
          <Select value={form.departmentId} onValueChange={(v) => setField("departmentId", v)}>
            <SelectTrigger id="reg-dept" className="w-full" aria-label="Department">
              <SelectValue placeholder={deptLoading ? "Loading departments…" : "Select department"} />
            </SelectTrigger>
            <SelectContent className="max-h-64">
              {departments.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.code} — {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {field("departmentId")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reg-sem" className="text-ink">Semester</Label>
          <Select value={form.semester} onValueChange={(v) => setField("semester", v)}>
            <SelectTrigger id="reg-sem" className="w-full" aria-label="Semester">
              <SelectValue placeholder="Select semester" />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: 8 }, (_, i) => i + 1).map((n) => (
                <SelectItem key={n} value={String(n)}>
                  Semester {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {field("semester")}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="reg-password" className="text-ink">Password</Label>
          <Input
            id="reg-password"
            type="password"
            value={form.password}
            onChange={(e) => setField("password", e.target.value)}
            placeholder="Min. 6 characters"
            autoComplete="new-password"
          />
          {field("password")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reg-confirm" className="text-ink">Confirm Password</Label>
          <Input
            id="reg-confirm"
            type="password"
            value={form.confirmPassword}
            onChange={(e) => setField("confirmPassword", e.target.value)}
            placeholder="Repeat password"
            autoComplete="new-password"
          />
          {field("confirmPassword")}
        </div>
      </div>

      {error ? <p className="text-sm font-medium text-coral-deep">{error}</p> : null}

      <Button type="submit" disabled={busy} className="w-full bg-teal-action font-medium text-white hover:bg-teal-action-dark">
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        {busy ? "Creating account…" : "Create student account"}
      </Button>
    </form>
  );
}

/* ============================ FORGOT ============================ */

function ForgotForm({ onContinue }: { onContinue: (token: string) => void }) {
  const [identifier, setIdentifier] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string; demoToken?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    if (!identifier.trim()) {
      setError("Enter your USN, staff ID or email.");
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ success: boolean; demoToken?: string; message: string }>("auth/forgot", {
        method: "POST",
        json: { identifier: identifier.trim() },
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const copyToken = async () => {
    if (!result?.demoToken) return;
    try {
      await navigator.clipboard.writeText(result.demoToken);
      setCopied(true);
      toast.success("Recovery code copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy — please select the code manually.");
    }
  };

  return (
    <div>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="forgot-id" className="text-ink">USN / Staff ID / Email</Label>
          <Input
            id="forgot-id"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="e.g. CS001 or you@college.edu"
          />
        </div>

        {error ? <p className="text-sm font-medium text-coral-deep">{error}</p> : null}

        <Button type="submit" disabled={busy} className="w-full bg-teal-action font-medium text-white hover:bg-teal-action-dark">
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          {busy ? "Sending…" : "Send recovery code"}
        </Button>
      </form>

      <p className="mt-4 text-[11px] leading-relaxed text-ink-soft">
        Recovery only resets the password — the account keeps its role and permissions.
      </p>

      {result ? (
        result.demoToken ? (
          <div className="mt-5 rounded-xl border border-coral/40 bg-coral-tint p-4">
            <p className="text-sm font-medium text-coral-deep">{result.message}</p>
            <div className="mt-3 flex items-center gap-2">
              <code className="flex-1 truncate rounded-md border border-teal-deep/10 bg-panel px-2.5 py-1.5 font-mono text-xs text-ink">
                {result.demoToken}
              </code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="border-teal-action/40 h-8 shrink-0 text-teal-action hover:bg-teal-tint hover:text-teal-action-dark"
                onClick={copyToken}
                aria-label="Copy recovery code"
              >
                {copied ? <Check className="mr-1 h-3.5 w-3.5" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <Button
              type="button"
              className="mt-3 w-full bg-teal-action font-medium text-white hover:bg-teal-action-dark"
              onClick={() => onContinue(result.demoToken ?? "")}
            >
              Continue to reset
            </Button>
          </div>
        ) : (
          <div className="mt-5 rounded-xl border border-teal-deep/15 bg-aqua p-4">
            <p className="text-sm text-ink">{result.message}</p>
          </div>
        )
      ) : null}
    </div>
  );
}

/* ============================ RESET ============================ */

function ResetForm({ initialToken, onDone }: { initialToken: string; onDone: () => void }) {
  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldError(null);
    if (!token.trim()) {
      setFieldError("Paste the recovery code you received.");
      return;
    }
    if (password.length < 6) {
      setFieldError("New password must be at least 6 characters.");
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ success: boolean; message: string }>("auth/reset", {
        method: "POST",
        json: { token: token.trim(), newPassword: password },
      });
      toast.success(res.message || "Password updated. Sign in with your new password.");
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="reset-token" className="text-ink">Recovery code</Label>
        <Input
          id="reset-token"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Paste the code from the previous step"
          className="font-mono text-xs"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="reset-password" className="text-ink">New password</Label>
        <div className="relative">
          <Input
            id="reset-password"
            type={show ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Min. 6 characters"
            autoComplete="new-password"
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "Hide password" : "Show password"}
            className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-ink-soft transition hover:bg-teal-tint hover:text-ink"
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {fieldError ? <p className="text-sm font-medium text-coral-deep">{fieldError}</p> : null}
      {error ? <p className="text-sm font-medium text-coral-deep">{error}</p> : null}

      <Button type="submit" disabled={busy} className="w-full bg-teal-action font-medium text-white hover:bg-teal-action-dark">
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        {busy ? "Updating…" : "Set new password"}
      </Button>
    </form>
  );
}
