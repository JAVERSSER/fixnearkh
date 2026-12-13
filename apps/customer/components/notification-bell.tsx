"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BriefcaseBusiness, CircleCheck, MapPin, MessageCircle, PhoneMissed, Truck, Wrench, XCircle } from "lucide-react";
import { MOCK_CUSTOMER_PROFILE } from "@fixnear/mock-data";
import { createClient } from "@fixnear/supabase/client";
import { NotificationMenu, type NotificationItem, type NotificationMenuLabels } from "@fixnear/ui";
import { useLocale, type TranslationKey } from "@fixnear/ui/i18n";
import { useComms } from "@fixnear/comms";

/** Same customer as lib/data's CURRENT_CUSTOMER (that module is server-only). */
const CUSTOMER_ID = MOCK_CUSTOMER_PROFILE.id;
const DAY_MS = 24 * 60 * 60 * 1000;
const POLL_MS = 30_000;

type JobLite = {
  id: string; code: string; status: string; created_at: string; updated_at: string | null;
  cancelled_by: string | null; cancelled_at: string | null; reject_reason: string | null;
  technician: { name: string } | null;
};

const PROGRESS: Record<string, { key: TranslationKey; icon: React.ReactNode }> = {
  accepted: { key: "notif.c.accepted", icon: <BriefcaseBusiness /> },
  on_the_way: { key: "notif.c.onTheWay", icon: <Truck /> },
  arrived: { key: "notif.c.arrived", icon: <MapPin /> },
  working: { key: "notif.c.working", icon: <Wrench /> },
};

/**
 * Customer bell: what the technician did on your requests (accepted, on the
 * way, arrived, working, finished), requests they declined in the last day,
 * and unread messages or missed calls. Each status change is a new item, so
 * it shows as unread again. Realtime on your jobs plus a 30 s poll.
 */
export function NotificationBell({ className }: { className?: string }) {
  const { t } = useLocale();
  const { unread, missed } = useComms();
  const [jobs, setJobs] = useState<JobLite[] | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("jobs")
      .select("id, code, status, created_at, updated_at, cancelled_by, cancelled_at, reject_reason, technician:technicians(name)")
      .eq("customer_id", CUSTOMER_ID)
      .in("status", ["accepted", "on_the_way", "arrived", "working", "awaiting_confirmation", "cancelled"])
      .order("created_at", { ascending: false })
      .limit(30);
    setJobs((cur) => (error ? cur ?? [] : (data as unknown as JobLite[])));
  }, []);

  useEffect(() => {
    void load();
    const supabase = createClient();
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(debounce); debounce = setTimeout(() => void load(), 500); };
    const channel = supabase
      .channel(`customer:notifications:${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "jobs", filter: `customer_id=eq.${CUSTOMER_ID}` }, soon)
      .subscribe();
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(onVisible, POLL_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(debounce);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [load]);

  const items = useMemo<NotificationItem[] | null>(() => {
    if (!jobs) return null;
    const out: (NotificationItem & { sort: string })[] = [];
    const now = new Date().toISOString();
    for (const j of jobs) {
      const name = j.technician?.name || t("cancel.theTechnician");
      const at = j.updated_at ?? j.created_at;
      const p = PROGRESS[j.status];
      if (p) {
        out.push({ id: `${j.id}:${j.status}`, title: t(p.key, { name, code: j.code }), at, sort: at, href: "/bookings?tab=active", icon: p.icon, tone: "info" });
      } else if (j.status === "awaiting_confirmation") {
        out.push({ id: `${j.id}:done`, title: t("alert.jobDone", { name, code: j.code }), detail: t("alert.jobDoneBody"), at, sort: at, href: `/bookings?tab=completed&job=${j.id}`, icon: <CircleCheck />, tone: "success" });
      } else if (j.status === "cancelled" && j.cancelled_by !== "customer" && j.cancelled_at && Date.now() - new Date(j.cancelled_at).getTime() < DAY_MS) {
        const title = j.cancelled_by === "technician" ? t("notif.c.declined", { name, code: j.code }) : t("notif.c.closed", { code: j.code });
        out.push({ id: `${j.id}:cancelled`, title, detail: j.reject_reason || t("notif.c.tryAnother"), at: j.cancelled_at, sort: j.cancelled_at, href: "/bookings?tab=closed", icon: <XCircle />, tone: "danger" });
      }
    }
    if (unread > 0) out.push({ id: `messages:${unread}`, title: unread === 1 ? t("notif.messagesOne") : t("notif.messages", { count: unread }), sort: now, href: "/messages", icon: <MessageCircle />, tone: "info" });
    if (missed > 0) out.push({ id: `missed:${missed}`, title: missed === 1 ? t("notif.missedOne") : t("notif.missed", { count: missed }), sort: now, href: "/messages", icon: <PhoneMissed />, tone: "danger" });
    return out.sort((a, b) => (a.sort < b.sort ? 1 : -1)).map(({ sort: _s, ...n }) => n);
  }, [jobs, unread, missed, t]);

  const labels = useMemo<NotificationMenuLabels>(() => ({
    title: t("notif.title"),
    markAllRead: t("notif.markAllRead"),
    empty: t("notif.empty"),
    loading: t("notif.loading"),
    button: (n) => (n ? t("notif.buttonNew", { count: n }) : t("notif.button")),
    ago: (iso) => {
      const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
      if (s < 60) return t("notif.justNow");
      if (s < 3600) return t("notif.minAgo", { n: Math.floor(s / 60) });
      if (s < 86400) return t("notif.hourAgo", { n: Math.floor(s / 3600) });
      return t("notif.dayAgo", { n: Math.floor(s / 86400) });
    },
  }), [t]);

  return <NotificationMenu className={className} items={items} storageKey="fixnear:customer-notifications-seen" labels={labels} onOpen={() => void load()} />;
}
