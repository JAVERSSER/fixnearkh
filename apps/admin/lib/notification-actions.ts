"use server";

import { can } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";
import { getAdminSession } from "./data";

export type AdminNotification = {
  id: string;
  kind: "join-request" | "new-job" | "cancelled" | "payment";
  title: string;
  detail: string;
  at: string;
  href: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * What needs an admin's attention, newest first: technicians waiting for
 * approval, job requests no technician has accepted yet, cancellations and
 * online subscription payments from the last 24 hours. Each source is only
 * read if the admin's role may see it; a source that can't be read (e.g. a
 * migration not run yet) is skipped rather than failing the bell.
 */
export async function getAdminNotifications(): Promise<AdminNotification[]> {
  const session = await getAdminSession();
  if (session.status !== "admin") return [];
  const role = session.admin.role;
  const supabase = await createClient();
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const out: AdminNotification[] = [];

  const tasks: Promise<void>[] = [];

  if (can(role, "verification.review")) {
    tasks.push((async () => {
      const { data, error } = await supabase.rpc("list_technician_applications");
      if (error || !data) return;
      for (const r of data as { id: string; full_name: string; district: string; status: string; updated_at: string }[]) {
        if (r.status !== "pending") continue;
        out.push({ id: `join:${r.id}:${r.updated_at}`, kind: "join-request", title: `${r.full_name || "A technician"} wants to join`, detail: r.district ? `Waiting for approval · ${r.district}` : "Waiting for approval", at: r.updated_at, href: "/join-requests" });
      }
    })());
  }

  if (can(role, "jobs.manage")) {
    tasks.push((async () => {
      const { data, error } = await supabase.from("jobs").select("id, code, title, customer_name, status, created_at").eq("status", "pending").order("created_at", { ascending: false }).limit(20);
      if (error || !data) return;
      for (const j of data as { id: string; code: string; title: string; customer_name: string; created_at: string }[]) {
        out.push({ id: `job:${j.id}`, kind: "new-job", title: `New request ${j.code}`, detail: `${j.title} · ${j.customer_name} · not accepted yet`, at: j.created_at, href: "/jobs" });
      }
    })());
    tasks.push((async () => {
      const { data, error } = await supabase.from("jobs").select("id, code, customer_name, cancelled_by, cancelled_at, reject_reason").eq("status", "cancelled").gte("cancelled_at", since).order("cancelled_at", { ascending: false }).limit(20);
      if (error || !data) return;
      for (const j of data as { id: string; code: string; customer_name: string; cancelled_by: string | null; cancelled_at: string; reject_reason: string | null }[]) {
        const who = j.cancelled_by === "customer" ? `Cancelled by ${j.customer_name}` : "Declined by the technician";
        out.push({ id: `cancel:${j.id}`, kind: "cancelled", title: `${j.code} was cancelled`, detail: j.reject_reason ? `${who} · ${j.reject_reason}` : who, at: j.cancelled_at, href: "/jobs" });
      }
    })());
  }

  if (can(role, "finance.view")) {
    tasks.push((async () => {
      const { data, error } = await supabase.from("subscription_checkouts").select("tran_id, months, amount, currency, paid_at").eq("status", "paid").gte("paid_at", since).order("paid_at", { ascending: false }).limit(20);
      if (error || !data) return;
      for (const c of data as { tran_id: string; months: number; amount: number; currency: string; paid_at: string }[]) {
        out.push({ id: `pay:${c.tran_id}`, kind: "payment", title: "Subscription paid online", detail: `${Number(c.amount).toFixed(2)} ${c.currency} · ${c.months} month${c.months === 1 ? "" : "s"} · ABA`, at: c.paid_at, href: "/subscriptions" });
      }
    })());
  }

  await Promise.all(tasks);
  return out.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 40);
}
