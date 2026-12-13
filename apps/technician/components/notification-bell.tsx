"use client";

import { useMemo } from "react";
import { AlertTriangle, BriefcaseBusiness, CircleCheck, CreditCard, MessageCircle, PhoneMissed, XCircle } from "lucide-react";
import { formatUsd, subscriptionState } from "@fixnear/core";
import { NotificationMenu, type NotificationItem, type NotificationMenuLabels } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { useComms } from "@fixnear/comms";
import { useJobs } from "./jobs/jobs-provider";
import { useSubscriptionInfo } from "./subscription-banner";

const DAY_MS = 24 * 60 * 60 * 1000;
const recent = (iso: string | undefined) => !!iso && Date.now() - new Date(iso).getTime() < DAY_MS;

/**
 * Technician bell. Built from state the app already keeps live (jobs via
 * Realtime, the message inbox, the subscription), so it needs no extra
 * requests: new requests, customer cancellations, confirmations and disputes
 * from the last day, unread messages and missed calls, and renewal warnings.
 */
export function NotificationBell() {
  const { t, locale } = useLocale();
  const { jobs } = useJobs();
  const { unread, missed } = useComms();
  const sub = useSubscriptionInfo();

  const items = useMemo<NotificationItem[]>(() => {
    const out: (NotificationItem & { sort: string })[] = [];
    const now = new Date().toISOString();

    for (const j of jobs) {
      if (j.status === "pending") {
        out.push({ id: `new:${j.id}`, title: t("notif.newRequest", { code: j.code }), detail: t("notif.newRequestBody", { title: j.title, customer: j.customerName }), at: j.createdAt, sort: j.createdAt, href: "/jobs?tab=incoming", icon: <BriefcaseBusiness />, tone: "success" });
      } else if (j.status === "cancelled" && j.cancelledBy === "customer" && recent(j.cancelledAt)) {
        out.push({ id: `cancel:${j.id}`, title: t("notif.cancelled", { code: j.code }), detail: j.rejectReason, at: j.cancelledAt, sort: j.cancelledAt!, href: "/jobs?tab=cancelled", icon: <XCircle />, tone: "danger" });
      } else if (j.status === "completed" && recent(j.confirmedAt)) {
        out.push({ id: `done:${j.id}`, title: t("notif.confirmed", { customer: j.customerName, code: j.code }), detail: j.amount != null ? t("notif.confirmedBody", { amount: formatUsd(j.amount) }) : undefined, at: j.confirmedAt, sort: j.confirmedAt!, href: "/jobs?tab=completed", icon: <CircleCheck />, tone: "info" });
      } else if (j.status === "disputed") {
        out.push({ id: `dispute:${j.id}`, title: t("notif.disputed", { customer: j.customerName, code: j.code }), detail: j.disputeReason, sort: j.createdAt, href: "/jobs?tab=history", icon: <AlertTriangle />, tone: "warning" });
      }
    }

    // Counts change as messages arrive, so the id does too: a new message shows as unread again.
    if (unread > 0) out.push({ id: `messages:${unread}`, title: unread === 1 ? t("notif.messagesOne") : t("notif.messages", { count: unread }), sort: now, href: "/messages", icon: <MessageCircle />, tone: "info" });
    if (missed > 0) out.push({ id: `missed:${missed}`, title: missed === 1 ? t("notif.missedOne") : t("notif.missed", { count: missed }), sort: now, href: "/messages", icon: <PhoneMissed />, tone: "danger" });

    if (sub.known) {
      const { state, daysLeft } = subscriptionState(sub.paidUntil);
      if (state !== "active") {
        const title = state === "never" ? t("sub.neverTitle") : state === "expired" ? t("sub.expiredTitle") : daysLeft === 1 ? t("sub.expiringTitleOne") : t("sub.expiringTitle", { days: String(daysLeft) });
        out.push({ id: `sub:${state}:${sub.paidUntil ?? "none"}`, title, detail: t("sub.payNow"), sort: now, href: "/subscription", icon: <CreditCard />, tone: state === "expiring" ? "warning" : "danger" });
      }
    }

    return out.sort((a, b) => (a.sort < b.sort ? 1 : -1)).map(({ sort: _s, ...n }) => n);
  }, [jobs, unread, missed, sub.known, sub.paidUntil, t]);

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
  }), [t, locale]); // eslint-disable-line react-hooks/exhaustive-deps

  return <NotificationMenu items={items} storageKey="fixnear:technician-notifications-seen" labels={labels} />;
}
