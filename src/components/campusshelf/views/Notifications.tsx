"use client";

import { useEffect, useState } from "react";
import { AlarmClock, AlertTriangle, Bell, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BackButton, EmptyState, ErrorBox, api, fmtDateTime, runMutation, useAsyncData, type NotificationItem,
} from "../ui";
import { useApp } from "../context";

/* ================= Type-based styling ================= */

type TypeStyle = { icon: React.ReactNode; circle: string };

const TYPE_STYLE: Record<string, TypeStyle> = {
  SUCCESS: { icon: <CheckCircle2 className="h-5 w-5 text-sage" />, circle: "bg-sage-soft" },
  WARNING: { icon: <AlertTriangle className="h-5 w-5 text-terracotta" />, circle: "bg-terracotta/10" },
  DUE_APPROACHING: { icon: <AlertTriangle className="h-5 w-5 text-terracotta" />, circle: "bg-terracotta/10" },
  OVERDUE: { icon: <AlarmClock className="h-5 w-5 text-terracotta" />, circle: "bg-terracotta/10" },
  INFO: { icon: <Bell className="h-5 w-5 text-teal-action" />, circle: "bg-teal-tint" },
};

function iconFor(type: string): TypeStyle {
  return TYPE_STYLE[type] ?? TYPE_STYLE.INFO;
}

/* ================= View ================= */

export default function Notifications() {
  const { setUnread, goBack } = useApp();
  const [busyId, setBusyId] = useState<string | null>(null);
  const { data, loading, error, refetch, reload } = useAsyncData<{ items: NotificationItem[]; unread: number }>(
    () => api("notifications"),
    [],
  );
  const items = data?.items ?? [];
  const unreadCount = data?.unread ?? 0;

  // keep the navbar badge in sync with this page
  useEffect(() => {
    if (data) setUnread(data.unread);
  }, [data, setUnread]);

  const markOne = async (n: NotificationItem) => {
    if (n.read || busyId) return;
    setBusyId(n.id);
    const okRes = await runMutation(() => api(`notifications/${n.id}/read`, { method: "POST" }));
    setBusyId(null);
    if (okRes) refetch();
  };

  const markAll = async () => {
    const okRes = await runMutation(
      () => api("notifications/read-all", { method: "POST" }),
      "All notifications marked as read",
    );
    if (okRes) refetch();
  };

  const allRead = unreadCount === 0;

  return (
    <div className="min-h-full bg-mist">
      {/* ================= Header band — aqua ================= */}
      <section className="border-b border-teal-deep/10 bg-aqua" aria-label="Notifications header">
        <div className="mx-auto max-w-3xl px-4 py-7 sm:px-6 sm:py-9">
          <BackButton onClick={() => goBack({ name: "landing" })} className="mb-3" />
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-coral-deep">
                <span className="hidden h-[1.5px] w-6 bg-coral/70 sm:block" aria-hidden="true" />
                Your inbox
                <span className="ornament-coral" aria-hidden="true" />
              </p>
              <h1 className="mt-2 font-display text-3xl font-bold text-ink sm:text-4xl">Notifications</h1>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-soft">
                Reservation updates, due-date reminders and library announcements appear here.
              </p>
            </div>
            <Button
              className="h-11 shrink-0 bg-teal-action font-semibold text-white transition hover:bg-teal-action-dark"
              onClick={markAll}
              disabled={allRead || (loading && !data)}
            >
              Mark all read
            </Button>
          </div>
        </div>
      </section>

      {/* ================= List ================= */}
      <section className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10" aria-label="Notifications list">
        {error ? (
          <ErrorBox message={error} onRetry={reload} />
        ) : loading && !data ? (
          <div className="space-y-2" aria-hidden="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-[86px] rounded-xl border-0 bg-teal-tint/70" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-6 w-6" />}
            title="You're all caught up"
            hint="No notifications right now. Reservation decisions, due-date reminders and announcements will show up here."
          />
        ) : (
          <div className="card-teal cs-scroll-teal max-h-[70vh] overflow-y-auto rounded-xl">
            {items.map((n) => {
              const style = iconFor(n.type);
              const unread = !n.read;
              return (
                <button
                  key={n.id}
                  onClick={() => markOne(n)}
                  disabled={n.read || busyId === n.id}
                  aria-label={unread ? `Mark "${n.title}" as read` : n.title}
                  className={`flex w-full items-start gap-3 border-b border-teal-deep/10 border-l-2 p-4 text-left transition last:border-b-0 sm:p-5 ${
                    unread
                      ? "border-l-coral bg-coral-tint/50 hover:bg-coral-tint/80"
                      : "border-l-transparent hover:bg-aqua/60"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${style.circle}`}
                    aria-hidden="true"
                  >
                    {style.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-ink">{n.title}</span>
                      {unread ? (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-coral" aria-hidden="true" />
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-ink-soft">{n.message}</span>
                    <span className="mt-1 block text-xs text-ink-soft/70">{fmtDateTime(n.createdAt)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <p className="mt-4 text-xs text-ink-soft/70">
          Tip: select an unread notification to mark it as read.
        </p>
      </section>
    </div>
  );
}
