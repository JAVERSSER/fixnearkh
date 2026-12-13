"use client";

import { forwardRef, useCallback, useEffect, useState } from "react";
import { BriefcaseBusiness, CreditCard, UserPlus, XCircle } from "lucide-react";
import { createClient } from "@fixnear/supabase/client";
import { NotificationMenu, timeAgoEn, type NotificationItem, type NotificationMenuHandle, type NotificationTone } from "@fixnear/ui";
import { getAdminNotifications, type AdminNotification } from "@/lib/notification-actions";

const POLL_MS = 30_000;

const LOOK: Record<AdminNotification["kind"], { icon: React.ReactNode; tone: NotificationTone }> = {
  "join-request": { icon: <UserPlus />, tone: "warning" },
  "new-job": { icon: <BriefcaseBusiness />, tone: "success" },
  cancelled: { icon: <XCircle />, tone: "danger" },
  payment: { icon: <CreditCard />, tone: "info" },
};

const LABELS = {
  title: "Notifications",
  markAllRead: "Mark all read",
  empty: "You're all caught up.",
  loading: "Loading…",
  button: (n: number) => (n ? `Notifications (${n} new)` : "Notifications"),
  ago: timeAgoEn,
};

export type NotificationBellHandle = NotificationMenuHandle;

/**
 * Admin bell (see getAdminNotifications). Job changes arrive instantly through
 * Realtime; everything else refreshes every 30 s, on focus and when opened.
 */
export const NotificationBell = forwardRef<NotificationBellHandle>(function NotificationBell(_props, ref) {
  const [items, setItems] = useState<NotificationItem[] | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await getAdminNotifications();
      setItems(next.map(({ kind, ...n }) => ({ ...n, ...LOOK[kind] })));
    } catch {
      setItems((cur) => cur ?? []);
    }
  }, []);

  useEffect(() => {
    void load();
    const supabase = createClient();
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(debounce); debounce = setTimeout(() => void load(), 800); };
    const channel = supabase
      .channel(`admin:notifications:${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "jobs" }, soon)
      .subscribe();
    const timer = setInterval(() => { if (document.visibilityState === "visible") void load(); }, POLL_MS);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      clearTimeout(debounce);
      window.removeEventListener("focus", onFocus);
      void supabase.removeChannel(channel);
    };
  }, [load]);

  return <NotificationMenu ref={ref} items={items} storageKey="fixnear:admin-notifications-seen" labels={LABELS} onOpen={() => void load()} />;
});
