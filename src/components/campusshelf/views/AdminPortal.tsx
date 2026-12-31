"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ArrowRight, BookMarked, BookOpen, BookUp2, ExternalLink, KeyRound, LayoutDashboard,
  MoreHorizontal, Network, Newspaper, Pencil, Plus, ScrollText, Settings, ShieldCheck,
  Trash2, UserPlus, Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal,
  DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  BackButton, ConfirmDialog, EmptyState, ErrorBox, Logo, StatCard,
  api, fmtDateTime, runMutation, useAsyncData,
} from "../ui";
import { useApp } from "../context";

/* ================= Types ================= */

type TabId = "overview" | "users" | "departments" | "settings" | "knowledge" | "audit";
type IconType = React.ComponentType<{ className?: string }>;
type Role = "STUDENT" | "LIBRARIAN" | "ADMIN";

type SystemStats = {
  stats: {
    users: number; students: number; librarians: number; admins: number;
    books: number; copies: number; borrowings: number; activeLoans: number;
    reservations: number; resources: number; projects: number; papers: number; logs: number;
  };
};

type UserRow = {
  id: string; loginId: string; name: string; email: string;
  role: Role; active: boolean; createdAt: string;
  usn?: string | null; department?: string | null; semester?: number | null;
  activeLoans: number;
};

type DepartmentRow = {
  id: string; code: string; name: string;
  bookCount: number; subjectCount: number; studentCount: number;
  subjects: { id: string; code: string; name: string; semester: number }[];
};

type SubjectRow = {
  id: string; code: string; name: string; semester: number;
  department: { code: string; name: string };
  _count: { books: number; resources: number; questionPapers: number };
};

type LibrarySettings = {
  borrowLimit: number; loanDays: number; maxRenewals: number;
  reservationLimit: number; reservationHoldDays: number;
  finePerDay: number; exchangeEnabled: boolean;
  holidayBorrowLimit?: number | null;
  holidayReturnRule?: string | null;
  maxFine?: number | null;
  openingHours?: string | null;
  holidayNotices?: string | null;
  updatedAt?: string;
};
type NumericKey = "borrowLimit" | "loanDays" | "maxRenewals" | "reservationLimit" | "reservationHoldDays" | "finePerDay";

type AuditRow = {
  id: string; action: string; detail: string; createdAt: string;
  user: { name: string; role: string; loginId: string } | null;
};

/* ================= Nav config ================= */

const NAV: { id: TabId; label: string; short: string; icon: IconType; description: string }[] = [
  { id: "overview", label: "Overview", short: "Overview", icon: LayoutDashboard, description: "A snapshot of people, collection and activity across the library." },
  { id: "users", label: "User Accounts", short: "Users", icon: Users, description: "Manage student, librarian and administrator accounts, roles and access." },
  { id: "departments", label: "Departments & Subjects", short: "Departments", icon: Network, description: "Organise the catalogue structure — departments and the subjects mapped to them." },
  { id: "settings", label: "Library Settings & Policies", short: "Settings", icon: Settings, description: "Circulation rules and official policies displayed in the Student Library Guide." },
  { id: "knowledge", label: "News & Insights", short: "News", icon: Newspaper, description: "Curate, verify and manage academic current-affairs articles and Today's Briefing." },
  { id: "audit", label: "Audit Logs", short: "Audit", icon: ScrollText, description: "A chronological trail of administrative actions performed in the portal." },
];

const STICKY_HEAD = "sticky top-0 z-10 bg-card";

/* ================= Small shared bits ================= */

function RoleBadge({ role }: { role: string }) {
  if (role === "ADMIN") return <Badge className="border-0 bg-navy text-ivory">Admin</Badge>;
  if (role === "LIBRARIAN") return <Badge variant="outline" className="border-gold/40 bg-gold/15 text-[#7a5f14]">Librarian</Badge>;
  return <Badge variant="outline" className="border-border text-muted-foreground">Student</Badge>;
}

function SectionSkeleton({ rows = 4, className = "h-16" }: { rows?: number; className?: string }) {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className={`${className} rounded-xl border-0`} />
      ))}
    </div>
  );
}

/* ================= Overview tab ================= */

function OverviewTab() {
  const { data, loading, error, reload } = useAsyncData<SystemStats>(() => api("system/stats"), []);
  const s = data?.stats;

  return (
    <div className="space-y-6">
      {error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[92px] rounded-xl border-0" />
          ))}
        </div>
      ) : s ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              icon={<Users className="h-5 w-5" />}
              label="Total users"
              value={s.users}
              hint={`${s.students} students · ${s.librarians} librarians · ${s.admins} admins`}
              tone="navy"
            />
            <StatCard
              icon={<BookOpen className="h-5 w-5" />}
              label="Book titles"
              value={s.books}
              hint={`${s.copies} physical copies`}
              tone="gold"
            />
            <StatCard
              icon={<BookUp2 className="h-5 w-5" />}
              label="Active loans"
              value={s.activeLoans}
              hint={`${s.borrowings} loans recorded in total`}
              tone="bluegrey"
            />
            <StatCard
              icon={<BookMarked className="h-5 w-5" />}
              label="Digital resources"
              value={s.resources}
              hint={`${s.papers} question papers · ${s.projects} projects`}
              tone="sage"
            />
            <StatCard
              icon={<ScrollText className="h-5 w-5" />}
              label="Audit entries"
              value={s.logs}
              hint="Administrative action trail"
              tone="terracotta"
            />
          </div>
        </>
      ) : null}
    </div>
  );
}

/* ================= User accounts tab ================= */

function UsersTab() {
  const { session } = useApp();
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const { data, loading, error, reload, refetch } = useAsyncData<{ items: UserRow[] }>(
    () => api(`users?role=${roleFilter}&query=${encodeURIComponent(debounced)}`),
    [roleFilter, debounced],
  );
  const users = data?.items ?? [];

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ name: "", loginId: "", email: "", role: "LIBRARIAN", password: "" });
  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
  const [resetPw, setResetPw] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);

  const isSelf = (u: UserRow) => session?.id === u.id;

  const setRole = async (u: UserRow, role: string) => {
    const okRes = await runMutation(
      () => api(`users/${u.id}`, { method: "PATCH", json: { role } }),
      `${u.name} is now ${role.charAt(0) + role.slice(1).toLowerCase()}`,
    );
    if (okRes) refetch();
  };

  const toggleActive = async (u: UserRow) => {
    const okRes = await runMutation(
      () => api(`users/${u.id}`, { method: "PATCH", json: { active: !u.active } }),
      u.active ? `${u.loginId} deactivated` : `${u.loginId} activated`,
    );
    if (okRes) refetch();
  };

  const doDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    const okRes = await runMutation(() => api(`users/${target.id}`, { method: "DELETE" }), `Account ${target.loginId} deleted`);
    if (okRes) refetch();
  };

  const doReset = async () => {
    if (!resetTarget) return;
    if (resetPw.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    const okRes = await runMutation(
      () => api(`users/${resetTarget.id}/reset-password`, { method: "POST", json: { newPassword: resetPw } }),
      `Password reset for ${resetTarget.loginId}`,
    );
    if (okRes) {
      setResetTarget(null);
      setResetPw("");
    }
  };

  const doCreate = async () => {
    const name = createForm.name.trim();
    const loginId = createForm.loginId.trim();
    const email = createForm.email.trim();
    if (!name || !loginId || !email) {
      toast.error("Please fill in name, ID and email");
      return;
    }
    if (createForm.password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    const okRes = await runMutation(
      () => api("users", { method: "POST", json: { name, loginId, email, role: createForm.role, password: createForm.password } }),
      `Staff account created for ${name}`,
    );
    if (okRes) {
      setCreateOpen(false);
      setCreateForm({ name: "", loginId: "", email: "", role: "LIBRARIAN", password: "" });
      reload();
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <Select value={roleFilter} onValueChange={(v) => setRoleFilter(v)}>
            <SelectTrigger className="w-full sm:w-44" aria-label="Filter by role">
              <SelectValue placeholder="All roles" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All roles</SelectItem>
              <SelectItem value="STUDENT">Students</SelectItem>
              <SelectItem value="LIBRARIAN">Librarians</SelectItem>
              <SelectItem value="ADMIN">Administrators</SelectItem>
            </SelectContent>
          </Select>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, ID or email…"
            className="h-10 flex-1 sm:max-w-xs"
            aria-label="Search users"
          />
        </div>
        <Button className="h-10 bg-navy hover:bg-navy-dark" onClick={() => setCreateOpen(true)}>
          <UserPlus className="mr-2 h-4 w-4" /> Create staff account
        </Button>
      </div>

      {/* List */}
      {error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : loading && !data ? (
        <SectionSkeleton rows={6} className="h-14" />
      ) : users.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No accounts found"
          hint={debounced || roleFilter !== "ALL" ? "Try a different search term or role filter." : "No user accounts exist yet."}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
          <div className="cs-scroll max-h-[560px] overflow-auto">
            <Table className="min-w-[900px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={STICKY_HEAD}>ID</TableHead>
                  <TableHead className={STICKY_HEAD}>Name</TableHead>
                  <TableHead className={STICKY_HEAD}>Email</TableHead>
                  <TableHead className={STICKY_HEAD}>Role</TableHead>
                  <TableHead className={STICKY_HEAD}>Dept / Sem</TableHead>
                  <TableHead className={STICKY_HEAD}>Loans</TableHead>
                  <TableHead className={STICKY_HEAD}>Status</TableHead>
                  <TableHead className={`${STICKY_HEAD} text-right`}>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => {
                  const self = isSelf(u);
                  return (
                    <TableRow key={u.id} className={self ? "bg-gold/5" : ""}>
                      <TableCell className="font-mono text-xs font-medium text-navy">{u.loginId}</TableCell>
                      <TableCell>
                        <span className="flex items-center gap-1.5 font-medium text-navy">
                          <span className="truncate">{u.name}</span>
                          {self ? (
                            <span className="shrink-0 rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#7a5f14]">(you)</span>
                          ) : null}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-[220px] truncate text-muted-foreground">{u.email}</TableCell>
                      <TableCell><RoleBadge role={u.role} /></TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {u.role === "STUDENT" ? `${u.department ?? "—"}${u.semester ? ` · Sem ${u.semester}` : ""}` : "—"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{u.role === "STUDENT" ? u.activeLoans : "—"}</TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                          <span className={`h-2 w-2 rounded-full ${u.active ? "bg-sage" : "bg-terracotta"}`} aria-hidden="true" />
                          <span className={u.active ? "text-sage" : "text-terracotta"}>{u.active ? "Active" : "Inactive"}</span>
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="outline" size="icon" className="h-9 w-9" aria-label={`Actions for ${u.name}`}>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuSub>
                              <DropdownMenuSubTrigger disabled={self}>Set role</DropdownMenuSubTrigger>
                              <DropdownMenuPortal>
                                <DropdownMenuSubContent>
                                  {(["STUDENT", "LIBRARIAN", "ADMIN"] as Role[]).map((r) => (
                                    <DropdownMenuItem
                                      key={r}
                                      disabled={self || r === u.role}
                                      onClick={() => setRole(u, r)}
                                    >
                                      {r.charAt(0) + r.slice(1).toLowerCase()}
                                    </DropdownMenuItem>
                                  ))}
                                </DropdownMenuSubContent>
                              </DropdownMenuPortal>
                            </DropdownMenuSub>
                            <DropdownMenuItem disabled={self} onClick={() => toggleActive(u)}>
                              {u.active ? "Deactivate account" : "Activate account"}
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => { setResetTarget(u); setResetPw(""); }}>
                              <KeyRound className="mr-2 h-4 w-4" /> Reset password
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              disabled={self}
                              className="text-destructive focus:text-destructive"
                              onClick={() => setDeleteTarget(u)}
                            >
                              <Trash2 className="mr-2 h-4 w-4" /> Delete account
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* Create staff dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-navy">Create staff account</DialogTitle>
            <DialogDescription>
              Students self-register through the public portal — here you create librarian or administrator accounts.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="staff-name">Full name</Label>
              <Input
                id="staff-name"
                value={createForm.name}
                onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Meera Raghavan"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="staff-login">Login / Staff ID</Label>
              <Input
                id="staff-login"
                value={createForm.loginId}
                onChange={(e) => setCreateForm((f) => ({ ...f, loginId: e.target.value }))}
                placeholder="e.g. LIB002"
                className="font-mono"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="staff-email">Email</Label>
              <Input
                id="staff-email"
                type="email"
                value={createForm.email}
                onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="staff@campusshelf.edu"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="staff-role">Role</Label>
              <Select value={createForm.role} onValueChange={(v) => setCreateForm((f) => ({ ...f, role: v }))}>
                <SelectTrigger id="staff-role"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="LIBRARIAN">Librarian</SelectItem>
                  <SelectItem value="ADMIN">Administrator</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="staff-password">Password</Label>
              <Input
                id="staff-password"
                type="password"
                value={createForm.password}
                onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Minimum 6 characters"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button className="bg-navy hover:bg-navy-dark" onClick={doCreate}>Create account</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset password dialog */}
      <Dialog
        open={resetTarget !== null}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-navy">Reset password</DialogTitle>
            <DialogDescription>
              Set a new password for <span className="font-mono font-medium">{resetTarget?.loginId}</span>
              {resetTarget?.name ? ` (${resetTarget.name})` : ""}.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              type="password"
              value={resetPw}
              onChange={(e) => setResetPw(e.target.value)}
              placeholder="Minimum 6 characters"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetTarget(null)}>Cancel</Button>
            <Button className="bg-navy hover:bg-navy-dark" onClick={doReset}>Reset password</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete this account?"
        description={
          deleteTarget
            ? `${deleteTarget.name} (${deleteTarget.loginId}) will be permanently removed. Accounts with active loans cannot be deleted.`
            : ""
        }
        confirmLabel="Delete account"
        destructive
        onConfirm={doDelete}
      />
    </div>
  );
}

/* ================= Departments & subjects tab ================= */

function DepartmentsTab() {
  const dept = useAsyncData<{ items: DepartmentRow[] }>(() => api("departments"), []);
  const [subjectDept, setSubjectDept] = useState("ALL");
  const subj = useAsyncData<{ items: SubjectRow[] }>(
    () => api(`subjects${subjectDept !== "ALL" ? `?departmentId=${subjectDept}` : ""}`),
    [subjectDept],
  );

  const departments = dept.data?.items ?? [];
  const subjects = subj.data?.items ?? [];

  // department dialog state
  const [addDeptOpen, setAddDeptOpen] = useState(false);
  const [deptCode, setDeptCode] = useState("");
  const [deptName, setDeptName] = useState("");
  const [editDept, setEditDept] = useState<DepartmentRow | null>(null);
  const [editDeptName, setEditDeptName] = useState("");
  const [deleteDept, setDeleteDept] = useState<DepartmentRow | null>(null);

  // subject dialog state
  const [addSubjOpen, setAddSubjOpen] = useState(false);
  const [subjForm, setSubjForm] = useState({ code: "", name: "", departmentId: "", semester: "1" });
  const [editSubj, setEditSubj] = useState<SubjectRow | null>(null);
  const [editSubjName, setEditSubjName] = useState("");
  const [editSubjSem, setEditSubjSem] = useState("1");
  const [deleteSubj, setDeleteSubj] = useState<SubjectRow | null>(null);

  const refreshAll = () => {
    dept.refetch();
    subj.refetch();
  };

  const doCreateDept = async () => {
    const code = deptCode.trim();
    const name = deptName.trim();
    if (!code || !name) {
      toast.error("Please enter both a code and a name");
      return;
    }
    const okRes = await runMutation(
      () => api("departments", { method: "POST", json: { code, name } }),
      `Department ${code.toUpperCase()} added`,
    );
    if (okRes) {
      setAddDeptOpen(false);
      setDeptCode("");
      setDeptName("");
      dept.refetch();
    }
  };

  const doUpdateDept = async () => {
    if (!editDept) return;
    const name = editDeptName.trim();
    if (name.length < 3) {
      toast.error("Department name must be at least 3 characters");
      return;
    }
    const okRes = await runMutation(
      () => api(`departments/${editDept.id}`, { method: "PUT", json: { name } }),
      "Department renamed",
    );
    if (okRes) {
      setEditDept(null);
      dept.refetch();
    }
  };

  const doDeleteDept = async () => {
    if (!deleteDept) return;
    const target = deleteDept;
    const okRes = await runMutation(
      () => api(`departments/${target.id}`, { method: "DELETE" }),
      `Department ${target.code} deleted`,
    );
    if (okRes) refreshAll();
  };

  const doCreateSubj = async () => {
    const code = subjForm.code.trim();
    const name = subjForm.name.trim();
    if (!code || !name || !subjForm.departmentId) {
      toast.error("Please fill in code, name and department");
      return;
    }
    const okRes = await runMutation(
      () => api("subjects", {
        method: "POST",
        json: { code, name, departmentId: subjForm.departmentId, semester: parseInt(subjForm.semester, 10) },
      }),
      `Subject ${code.toUpperCase()} added`,
    );
    if (okRes) {
      setAddSubjOpen(false);
      setSubjForm({ code: "", name: "", departmentId: "", semester: "1" });
      refreshAll();
    }
  };

  const doUpdateSubj = async () => {
    if (!editSubj) return;
    const name = editSubjName.trim();
    if (name.length < 3) {
      toast.error("Subject name must be at least 3 characters");
      return;
    }
    const okRes = await runMutation(
      () => api(`subjects/${editSubj.id}`, { method: "PUT", json: { name, semester: parseInt(editSubjSem, 10) } }),
      `Subject ${editSubj.code} updated`,
    );
    if (okRes) {
      setEditSubj(null);
      refreshAll();
    }
  };

  const doDeleteSubj = async () => {
    if (!deleteSubj) return;
    const target = deleteSubj;
    const okRes = await runMutation(
      () => api(`subjects/${target.id}`, { method: "DELETE" }),
      `Subject ${target.code} deleted`,
    );
    if (okRes) refreshAll();
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      {/* ---------- Departments ---------- */}
      <div className="rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-navy">Departments</h3>
            <p className="text-xs text-muted-foreground">Top-level shelves of the catalogue.</p>
          </div>
          <Button variant="outline" size="sm" className="h-9" onClick={() => setAddDeptOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> Add department
          </Button>
        </div>

        <div className="mt-4">
          {dept.error ? (
            <ErrorBox message={dept.error} onRetry={dept.reload} />
          ) : dept.loading && !dept.data ? (
            <SectionSkeleton rows={4} className="h-[68px]" />
          ) : departments.length === 0 ? (
            <EmptyState
              title="No departments yet"
              hint="Create the first department to start organising shelves and subjects."
              action={
                <Button variant="outline" onClick={() => setAddDeptOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" /> Add department
                </Button>
              }
            />
          ) : (
            <div className="cs-scroll max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {departments.map((d) => (
                <div key={d.id} className="flex items-center gap-3 rounded-lg border bg-card p-3 transition hover:border-gold/50">
                  <div className="flex h-9 min-w-[44px] shrink-0 items-center justify-center rounded-md bg-navy px-1.5 font-display text-[11px] font-bold text-gold-soft">
                    {d.code}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-navy">{d.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {d.bookCount} books · {d.subjectCount} subjects · {d.studentCount} students
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-9 w-9"
                      aria-label={`Rename ${d.name}`}
                      onClick={() => { setEditDept(d); setEditDeptName(d.name); }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Delete ${d.name}`}
                      onClick={() => setDeleteDept(d)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ---------- Subjects ---------- */}
      <div className="rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-navy">Subjects</h3>
            <p className="text-xs text-muted-foreground">Semester subjects linked to departments.</p>
          </div>
          <Button variant="outline" size="sm" className="h-9" onClick={() => setAddSubjOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> Add subject
          </Button>
        </div>

        <div className="mt-3">
          <Select value={subjectDept} onValueChange={(v) => setSubjectDept(v)}>
            <SelectTrigger className="w-full sm:w-64" aria-label="Filter subjects by department">
              <SelectValue placeholder="All departments" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All departments</SelectItem>
              {departments.map((d) => (
                <SelectItem key={d.id} value={d.id}>{d.code} — {d.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="mt-4">
          {subj.error ? (
            <ErrorBox message={subj.error} onRetry={subj.reload} />
          ) : subj.loading && !subj.data ? (
            <SectionSkeleton rows={5} className="h-[68px]" />
          ) : subjects.length === 0 ? (
            <EmptyState
              title="No subjects found"
              hint={subjectDept !== "ALL" ? "This department has no subjects yet." : "Add subjects to map books and resources to the syllabus."}
              action={
                <Button variant="outline" onClick={() => setAddSubjOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" /> Add subject
                </Button>
              }
            />
          ) : (
            <div className="cs-scroll max-h-[380px] space-y-2 overflow-y-auto pr-1">
              {subjects.map((s) => (
                <div key={s.id} className="flex items-center gap-3 rounded-lg border bg-card p-3 transition hover:border-gold/50">
                  <div className="flex h-9 min-w-[64px] shrink-0 items-center justify-center rounded-md bg-bluegrey-tint px-1.5 text-center font-mono text-[10px] font-semibold text-bluegrey">
                    {s.code}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-navy">{s.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                      <Badge variant="outline" className="border-border/80 px-1.5 py-0 text-[10px]">Sem {s.semester}</Badge>
                      <span>{s.department.code}</span>
                      <span aria-hidden="true">·</span>
                      <span>{s._count.books} books · {s._count.resources} resources · {s._count.questionPapers} papers</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-9 w-9"
                      aria-label={`Edit ${s.name}`}
                      onClick={() => { setEditSubj(s); setEditSubjName(s.name); setEditSubjSem(String(s.semester)); }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Delete ${s.name}`}
                      onClick={() => setDeleteSubj(s)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ---------- Dialogs ---------- */}
      <Dialog open={addDeptOpen} onOpenChange={setAddDeptOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-navy">Add department</DialogTitle>
            <DialogDescription>Create a new top-level department shelf.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="dept-code">Code</Label>
              <Input
                id="dept-code"
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value)}
                placeholder="e.g. ECE"
                className="font-mono"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="dept-name">Name</Label>
              <Input
                id="dept-name"
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="e.g. Electronics & Communication"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddDeptOpen(false)}>Cancel</Button>
            <Button className="bg-navy hover:bg-navy-dark" onClick={doCreateDept}>Add department</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editDept !== null}
        onOpenChange={(open) => {
          if (!open) setEditDept(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-navy">Rename department</DialogTitle>
            <DialogDescription>
              Editing <span className="font-mono font-medium">{editDept?.code}</span> — {editDept?.name}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="edit-dept-name">Department name</Label>
            <Input
              id="edit-dept-name"
              value={editDeptName}
              onChange={(e) => setEditDeptName(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDept(null)}>Cancel</Button>
            <Button className="bg-navy hover:bg-navy-dark" onClick={doUpdateDept}>Save changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteDept !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteDept(null);
        }}
        title="Delete this department?"
        description={
          deleteDept
            ? `${deleteDept.code} — ${deleteDept.name} will be removed. Departments with linked books, subjects or students cannot be deleted.`
            : ""
        }
        confirmLabel="Delete department"
        destructive
        onConfirm={doDeleteDept}
      />

      <Dialog open={addSubjOpen} onOpenChange={setAddSubjOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-navy">Add subject</DialogTitle>
            <DialogDescription>Map a subject to a department and semester.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="subj-code">Code</Label>
              <Input
                id="subj-code"
                value={subjForm.code}
                onChange={(e) => setSubjForm((f) => ({ ...f, code: e.target.value }))}
                placeholder="e.g. CS301"
                className="font-mono"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="subj-name">Name</Label>
              <Input
                id="subj-name"
                value={subjForm.name}
                onChange={(e) => setSubjForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Operating Systems"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Department</Label>
                <Select
                  value={subjForm.departmentId}
                  onValueChange={(v) => setSubjForm((f) => ({ ...f, departmentId: v }))}
                >
                  <SelectTrigger><SelectValue placeholder="Select department" /></SelectTrigger>
                  <SelectContent>
                    {departments.map((d) => (
                      <SelectItem key={d.id} value={d.id}>{d.code} — {d.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Semester</Label>
                <Select
                  value={subjForm.semester}
                  onValueChange={(v) => setSubjForm((f) => ({ ...f, semester: v }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <SelectItem key={n} value={String(n)}>Semester {n}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddSubjOpen(false)}>Cancel</Button>
            <Button className="bg-navy hover:bg-navy-dark" onClick={doCreateSubj}>Add subject</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editSubj !== null}
        onOpenChange={(open) => {
          if (!open) setEditSubj(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-navy">Edit subject</DialogTitle>
            <DialogDescription>
              Editing <span className="font-mono font-medium">{editSubj?.code}</span> — {editSubj?.department.code}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="edit-subj-name">Subject name</Label>
              <Input
                id="edit-subj-name"
                value={editSubjName}
                onChange={(e) => setEditSubjName(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Semester</Label>
              <Select value={editSubjSem} onValueChange={(v) => setEditSubjSem(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <SelectItem key={n} value={String(n)}>Semester {n}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditSubj(null)}>Cancel</Button>
            <Button className="bg-navy hover:bg-navy-dark" onClick={doUpdateSubj}>Save changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteSubj !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteSubj(null);
        }}
        title="Delete this subject?"
        description={
          deleteSubj
            ? `${deleteSubj.code} — ${deleteSubj.name} will be removed. Subjects referenced by books, resources or papers cannot be deleted.`
            : ""
        }
        confirmLabel="Delete subject"
        destructive
        onConfirm={doDeleteSubj}
      />
    </div>
  );
}

/* ================= Library settings tab ================= */

const NUMERIC_FIELDS: { key: NumericKey; label: string; helper: string }[] = [
  { key: "borrowLimit", label: "Borrow limit", helper: "Maximum number of books a student may have on loan at once." },
  { key: "loanDays", label: "Loan period (days)", helper: "How many days a borrowed book may be kept." },
  { key: "maxRenewals", label: "Max renewals", helper: "How many times a loan can be extended before it must be returned." },
  { key: "reservationLimit", label: "Reservation limit", helper: "Maximum active reservations a student may hold." },
  { key: "reservationHoldDays", label: "Reservation hold (days)", helper: "How long an approved copy is held at the desk for collection." },
  { key: "finePerDay", label: "Fine per day", helper: "Amount charged per day for overdue returns." },
];

function SettingsTab() {
  const { data, loading, error, reload } = useAsyncData<{ settings: LibrarySettings }>(() => api("settings"), []);

  if (error) return <ErrorBox message={error} onRetry={reload} />;

  if (loading && !data) {
    return (
      <div className="space-y-4" aria-hidden="true">
        <Skeleton className="h-24 rounded-xl border-0" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl border-0" />
          ))}
        </div>
      </div>
    );
  }

  const settings = data?.settings;
  if (!settings) return null;

  return <SettingsForm initial={settings} onSaved={reload} />;
}

function SettingsForm({ initial, onSaved }: { initial: LibrarySettings; onSaved: () => void }) {
  const [form, setForm] = useState<LibrarySettings>(initial);

  const save = async () => {
    const okRes = await runMutation(() => api("settings", { method: "PUT", json: { ...form } }), "Library settings saved");
    if (okRes) onSaved();
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {NUMERIC_FIELDS.map((f) => (
          <div key={f.key} className="rounded-xl border bg-card p-4 shadow-sm">
            <Label htmlFor={`setting-${f.key}`} className="text-sm font-medium text-navy">{f.label}</Label>
            <Input
              id={`setting-${f.key}`}
              type="number"
              min={0}
              value={String(form[f.key])}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                setForm((prev) => (prev ? { ...prev, [f.key]: Number.isNaN(v) ? 0 : v } : prev));
              }}
              className="mt-2 h-10 w-28 font-display text-base font-semibold text-navy"
            />
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{f.helper}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-4 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
        <div>
          <Label htmlFor="setting-exchange" className="text-sm font-medium text-navy">Book exchange programme enabled</Label>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Allow students to submit book exchange requests through the portal.
          </p>
        </div>
        <Switch
          id="setting-exchange"
          checked={form.exchangeEnabled}
          onCheckedChange={(checked) => setForm((prev) => (prev ? { ...prev, exchangeEnabled: checked } : prev))}
        />
      </div>

      {/* Library Policies & Guide Configuration */}
      <div className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-navy">Library Policies &amp; Student Guide</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Values saved here appear live in the Student Portal &rarr; Library Guide. Leave blank if not yet configured.
            </p>
          </div>
          {initial.updatedAt ? (
            <span className="rounded-full border border-border bg-muted/50 px-3 py-1 text-[11px] font-medium text-muted-foreground">
              Last updated: {fmtDateTime(initial.updatedAt)}
            </span>
          ) : null}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="policy-holiday-limit" className="text-sm font-medium text-navy">Holiday additional book limit</Label>
            <Input
              id="policy-holiday-limit"
              type="number"
              min={0}
              max={20}
              placeholder="Not yet configured"
              value={form.holidayBorrowLimit ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const v = raw === "" ? null : parseInt(raw, 10);
                setForm((prev) => ({ ...prev, holidayBorrowLimit: v !== null && Number.isNaN(v) ? null : v }));
              }}
              className="mt-1.5 h-10 w-44 font-display text-base font-semibold text-navy"
            />
            <p className="mt-1.5 text-xs text-muted-foreground">Additional books students may borrow during holidays.</p>
          </div>

          <div>
            <Label htmlFor="policy-max-fine" className="text-sm font-medium text-navy">Maximum overdue fine (₹)</Label>
            <Input
              id="policy-max-fine"
              type="number"
              min={0}
              max={10000}
              placeholder="Not yet configured"
              value={form.maxFine ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const v = raw === "" ? null : parseInt(raw, 10);
                setForm((prev) => ({ ...prev, maxFine: v !== null && Number.isNaN(v) ? null : v }));
              }}
              className="mt-1.5 h-10 w-44 font-display text-base font-semibold text-navy"
            />
            <p className="mt-1.5 text-xs text-muted-foreground">Cap on overdue fine per loan, if applicable.</p>
          </div>

          <div className="sm:col-span-2">
            <Label htmlFor="policy-holiday-return" className="text-sm font-medium text-navy">Holiday return deadline / rule</Label>
            <Input
              id="policy-holiday-return"
              placeholder="e.g. Books issued for semester break must be returned within 3 working days of reopening"
              value={form.holidayReturnRule ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, holidayReturnRule: e.target.value }))}
              className="mt-1.5"
            />
          </div>

          <div>
            <Label htmlFor="policy-opening-hours" className="text-sm font-medium text-navy">Library opening hours &amp; working days</Label>
            <Textarea
              id="policy-opening-hours"
              rows={3}
              placeholder="e.g. Monday – Friday: 9:00 AM – 5:00 PM&#10;Saturday: 9:00 AM – 5:00 PM&#10;Sunday & Public Holidays: Closed"
              value={form.openingHours ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, openingHours: e.target.value }))}
              className="mt-1.5"
            />
          </div>

          <div>
            <Label htmlFor="policy-holiday-notices" className="text-sm font-medium text-navy">Holiday notices &amp; announcements</Label>
            <Textarea
              id="policy-holiday-notices"
              rows={3}
              placeholder="Official holiday schedule or important library announcements for students"
              value={form.holidayNotices ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, holidayNotices: e.target.value }))}
              className="mt-1.5"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-gold/40 bg-gold/10 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2 text-sm leading-relaxed text-[#775d17]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          Changes apply to new transactions and update the Student Library Guide immediately. Existing loans keep the rules they were issued under.
        </p>
        <Button className="h-10 shrink-0 bg-navy hover:bg-navy-dark" onClick={save}>
          Save settings &amp; policies
        </Button>
      </div>
    </div>
  );
}

/* ================= Audit logs tab ================= */

function AuditTab() {
  const [limit, setLimit] = useState(100);
  const { data, loading, error, reload } = useAsyncData<{ items: AuditRow[] }>(
    () => api(`audit-logs?limit=${limit}`),
    [limit],
  );
  const items = data?.items ?? [];
  const canLoadMore = !error && !loading && items.length >= limit && limit < 200;

  return (
    <div className="space-y-4">
      {error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : loading && !data ? (
        <SectionSkeleton rows={8} className="h-12" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="h-6 w-6" />}
          title="No audit entries yet"
          hint="Administrative actions such as account changes, settings updates and record deletions will appear here."
        />
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
            <div className="cs-scroll max-h-96 overflow-y-auto">
              <Table className="min-w-[760px]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className={STICKY_HEAD}>Time</TableHead>
                    <TableHead className={STICKY_HEAD}>Actor</TableHead>
                    <TableHead className={STICKY_HEAD}>Action</TableHead>
                    <TableHead className={STICKY_HEAD}>Detail</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {fmtDateTime(log.createdAt)}
                      </TableCell>
                      <TableCell>
                        {log.user ? (
                          <span className="flex items-center gap-1.5">
                            <span className="text-sm font-medium text-navy">{log.user.name}</span>
                            <RoleBadge role={log.user.role} />
                          </span>
                        ) : (
                          <span className="text-sm text-muted-foreground">System</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="border-border/80 bg-secondary font-mono text-[10px] text-bluegrey">
                          {log.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[380px] text-sm text-muted-foreground">
                        <span className="line-clamp-2">{log.detail}</span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
          {canLoadMore ? (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => setLimit((l) => l + 100)}>
                Load more
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/* ================= Main shell ================= */

export default function AdminPortal({ initialTab }: { initialTab?: string }) {
  const { session, navigate, goBack } = useApp();
  const [tab, setTab] = useState<TabId>(
    NAV.some((n) => n.id === initialTab) ? (initialTab as TabId) : "overview",
  );
  useEffect(() => {
    const resolved: TabId = NAV.some((n) => n.id === initialTab) ? (initialTab as TabId) : "overview";
    setTab(resolved);
  }, [initialTab]);
  const selectTab = (next: TabId) => {
    setTab(next);
    navigate({ name: "admin", tab: next === "overview" ? undefined : next });
  };
  const active = NAV.find((n) => n.id === tab) ?? NAV[0];
  const initials = (session?.name ?? "A")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="flex min-h-[calc(100vh-8rem)] flex-col md:flex-row">
      {/* ---------- Desktop sidebar (fixed below the global nav) ---------- */}
      <aside
        className="hidden w-60 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:sticky md:top-[4.25rem] md:flex md:h-[calc(100vh-4.25rem)] md:overflow-hidden md:border-r-0"
        aria-label="Admin portal navigation"
      >
        <div className="cs-scroll-dark flex-1 overflow-y-auto p-4">
          <div className="px-2 pb-4 pt-1">
            <Logo variant="light" size="sm" />
            <p className="mt-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-gold-soft">
              <span className="h-[1.5px] w-3.5 bg-gold/60" aria-hidden="true" /> Admin Portal
            </p>
          </div>
          <nav className="flex flex-col gap-1">
            {NAV.map((item) => {
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => selectTab(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                    isActive
                      ? "bg-ivory/10 text-ivory shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                      : "text-sidebar-foreground/70 hover:bg-ivory/5 hover:text-ivory"
                  }`}
                >
                  {isActive ? (
                    <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-gold" aria-hidden="true" />
                  ) : null}
                  <item.icon className={`h-4 w-4 shrink-0 ${isActive ? "text-gold-soft" : "text-sidebar-foreground/55"}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
        <div className="glass m-4 mt-0 rounded-xl p-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gold/30 bg-gradient-to-br from-gold/30 to-gold/10 font-display text-xs font-bold text-gold-soft">
              {initials}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ivory">{session?.name ?? "Administrator"}</span>
              <span className="block truncate font-mono text-[11px] text-sidebar-foreground/60">{session?.loginId}</span>
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mt-3 h-9 w-full border-ivory/15 bg-transparent text-sidebar-foreground/80 hover:bg-ivory/10 hover:text-ivory"
            onClick={() => navigate({ name: "landing" })}
          >
            Back to library
          </Button>
        </div>
      </aside>

      {/* ---------- Main column ---------- */}
      <div className="min-w-0 flex-1 bg-ivory">
        {/* Mobile chip bar */}
        <div className="sticky top-16 z-30 bg-sidebar text-sidebar-foreground md:hidden">
          <div className="cs-scroll-dark flex items-center gap-2 overflow-x-auto px-3 py-2.5">
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-soft">Admin</span>
            {NAV.map((item) => {
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => selectTab(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition ${
                    isActive
                      ? "bg-gold text-navy-dark"
                      : "bg-sidebar-accent/70 text-sidebar-foreground/80"
                  }`}
                >
                  <item.icon className="h-3.5 w-3.5" />
                  {item.short}
                </button>
              );
            })}
          </div>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6">
          <BackButton onClick={() => goBack({ name: "landing" })} className="mb-3" />
          <header className="mb-5">
            <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-gold-deep">
              <span className="h-[1.5px] w-5 bg-gold/60" aria-hidden="true" /> Admin Portal
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-bold text-navy sm:text-3xl">{active.label}</h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{active.description}</p>
          </header>

          <section aria-label={active.label}>
            {tab === "overview" && <OverviewTab />}
            {tab === "users" && <UsersTab />}
            {tab === "departments" && <DepartmentsTab />}
            {tab === "settings" && <SettingsTab />}
            {tab === "knowledge" && <KnowledgeTab />}
            {tab === "audit" && <AuditTab />}
          </section>
        </div>
      </div>
    </div>
  );
}

/* ================= Knowledge Corner tab ================= */

const KNOWLEDGE_CATEGORIES = [
  "National",
  "International",
  "Science & Technology",
  "Education",
  "Environment & Innovation",
] as const;

type KnowledgeRow = {
  id: string;
  title: string;
  summary: string;
  category: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  isBriefing: boolean;
  verified: boolean;
  updatedAt: string;
};

type KnowledgeFormState = {
  title: string;
  summary: string;
  category: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  isBriefing: boolean;
  verified: boolean;
};

const EMPTY_KNOWLEDGE_FORM: KnowledgeFormState = {
  title: "",
  summary: "",
  category: "Education",
  sourceName: "",
  sourceUrl: "",
  publishedAt: new Date().toISOString().slice(0, 16),
  isBriefing: false,
  verified: true,
};

function KnowledgeTab() {
  const { data, loading, error, reload, refetch } = useAsyncData<{ items: KnowledgeRow[] }>(
    () => api("knowledge-articles?includeUnverified=true"),
    [],
  );
  const items = data?.items ?? [];

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<KnowledgeRow | null>(null);
  const [form, setForm] = useState<KnowledgeFormState>(EMPTY_KNOWLEDGE_FORM);
  const [deleteTarget, setDeleteTarget] = useState<KnowledgeRow | null>(null);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_KNOWLEDGE_FORM, publishedAt: new Date().toISOString().slice(0, 16) });
    setDialogOpen(true);
  };

  const openEdit = (row: KnowledgeRow) => {
    setEditing(row);
    setForm({
      title: row.title,
      summary: row.summary,
      category: row.category,
      sourceName: row.sourceName,
      sourceUrl: row.sourceUrl,
      publishedAt: new Date(row.publishedAt).toISOString().slice(0, 16),
      isBriefing: row.isBriefing,
      verified: row.verified,
    });
    setDialogOpen(true);
  };

  const saveArticle = async () => {
    const payload = {
      ...form,
      publishedAt: form.publishedAt ? new Date(form.publishedAt).toISOString() : new Date().toISOString(),
    };
    const okRes = editing
      ? await runMutation(() => api(`knowledge-articles/${editing.id}`, { method: "PATCH", json: payload }), "Article updated")
      : await runMutation(() => api("knowledge-articles", { method: "POST", json: payload }), "Article published");
    if (okRes) {
      setDialogOpen(false);
      void refetch();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const okRes = await runMutation(
      () => api(`knowledge-articles/${deleteTarget.id}`, { method: "DELETE" }),
      "Article deleted",
    );
    setDeleteTarget(null);
    if (okRes) void refetch();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 shadow-sm">
        <div>
          <p className="text-sm font-medium text-navy">Curated Knowledge Corner Articles</p>
          <p className="text-xs text-muted-foreground">
            Only verified articles are visible to students and visitors. Always link to the original publisher.
          </p>
        </div>
        <Button className="bg-navy hover:bg-navy-dark" onClick={openCreate}>
          <Plus className="mr-1.5 h-4 w-4" /> Add article
        </Button>
      </div>

      {error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : loading && !data ? (
        <SectionSkeleton rows={5} className="h-14" />
      ) : items.length === 0 ? (
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <EmptyState
            icon={<Newspaper className="h-6 w-6 text-navy" />}
            title="No curated articles yet"
            hint="Add verified academic, science, education, or current-affairs summaries with original publisher links."
            action={<Button onClick={openCreate}>Add first article</Button>}
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Article</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Published</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="max-w-md">
                    <p className="font-medium text-navy line-clamp-1">{row.title}</p>
                    <p className="text-xs text-muted-foreground">{row.sourceName}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{row.category}</Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge className={row.verified ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground"}>
                        {row.verified ? "Verified" : "Draft"}
                      </Badge>
                      {row.isBriefing ? <Badge variant="outline" className="border-gold/50 text-[#7a5f14]">Briefing</Badge> : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{fmtDateTime(row.publishedAt)}</TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <a
                        href={row.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-navy"
                        aria-label="Open original article"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                      <Button variant="ghost" size="icon" onClick={() => openEdit(row)} aria-label="Edit article">
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setDeleteTarget(row)}
                        aria-label="Delete article"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-navy">{editing ? "Edit article" : "Add Knowledge Corner article"}</DialogTitle>
            <DialogDescription>Provide a short original summary and link to the verified publisher page.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="kc-title">Title</Label>
              <Input id="kc-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Category</Label>
                <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {KNOWLEDGE_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="kc-pub">Published Date &amp; Time</Label>
                <Input
                  id="kc-pub"
                  type="datetime-local"
                  value={form.publishedAt}
                  onChange={(e) => setForm({ ...form, publishedAt: e.target.value })}
                />
              </div>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="kc-source">Publisher / Source Name</Label>
                <Input id="kc-source" placeholder="e.g. Nature, PIB India, ISRO" value={form.sourceName} onChange={(e) => setForm({ ...form, sourceName: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="kc-url">Original Article URL</Label>
                <Input id="kc-url" placeholder="https://..." value={form.sourceUrl} onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="kc-summary">Short Original Summary</Label>
              <Textarea id="kc-summary" rows={3} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
            </div>
            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className="flex items-center gap-2 text-sm text-navy">
                <Switch checked={form.verified} onCheckedChange={(c) => setForm({ ...form, verified: c })} />
                Verified (visible to students)
              </label>
              <label className="flex items-center gap-2 text-sm text-navy">
                <Switch checked={form.isBriefing} onCheckedChange={(c) => setForm({ ...form, isBriefing: c })} />
                Feature in Today&apos;s Briefing
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button className="bg-navy hover:bg-navy-dark" onClick={saveArticle}>
              {editing ? "Save changes" : "Publish article"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Delete this article?"
        description={deleteTarget ? `"${deleteTarget.title}" will be permanently removed from Knowledge Corner.` : ""}
        confirmLabel="Delete article"
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}
