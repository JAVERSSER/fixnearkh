import { cache } from "react";
import { DEFAULT_CATEGORIES, JOB_SELECT, JOB_STATUS_META, can, type AdminRole, type JobRow } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";
import { getAdminSession, requirePermission } from "./data";

/*
 * "Needs attention": one list of the things an admin should act on, most
 * urgent first. Every rule is computed from live data, so an item drops off
 * by itself once it is fixed (job accepted, dispute resolved, request reviewed).
 * Tune the time limits here.
 */
export const ATTENTION_LIMITS = {
  /** A request no technician has accepted after this many minutes. */
  pendingMinutes: 15,
  /** A job under way with no status change for this many hours. */
  stuckHours: 4,
  /** Waiting for the customer to confirm for this many hours. */
  confirmHours: 24,
  /** A technician join request waiting this many hours. */
  joinRequestHours: 48,
};

export type AttentionPriority = "urgent" | "high" | "medium";
export type AttentionKind = "dispute" | "unaccepted" | "stuck" | "join_request";

export type AttentionItem = {
  id: string;
  kind: AttentionKind;
  priority: AttentionPriority;
  title: string;
  detail: string;
  /** When the clock started (job created, last status change, request sent). */
  since: string;
  href: string;
  /** The item's current state. "Handled" hides it only while this stays the same. */
  fingerprint: string;
};

/** An item an admin snoozed or marked handled, with who and why. */
export type HiddenAttentionItem = AttentionItem & {
  hidden: { action: "snoozed" | "handled"; until: string | null; note: string | null; by: string | null; at: string };
};

const PRIORITY_ORDER: Record<AttentionPriority, number> = { urgent: 0, high: 1, medium: 2 };
const UNDER_WAY = ["accepted", "on_the_way", "arrived", "working", "awaiting_confirmation"];
const categoryLabel = (slug: string) => DEFAULT_CATEGORIES.find((c) => c.slug === slug)?.en ?? slug;
const jobHref = (code: string) => `/jobs?q=${encodeURIComponent(code)}`;

type Job = JobRow & { updated_at?: string | null };

async function loadOpenJobs(): Promise<Job[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select(JOB_SELECT)
    .in("status", ["pending", "disputed", ...UNDER_WAY])
    .order("created_at", { ascending: true })
    .limit(2000);
  if (error) throw new Error(`Supabase: could not load open jobs — ${error.message}`);
  return data as Job[];
}

type JoinRow = { id: string; full_name: string; district: string | null; phone: string | null; status: string; created_at: string; updated_at: string | null };

type ActionRow = { item_id: string; action: "snoozed" | "handled"; snoozed_until: string | null; fingerprint: string | null; note: string | null; actor_email: string | null; created_at: string };

/** Snoozed / handled items (0024). `ready: false` before that migration is run. */
async function loadActions(): Promise<{ ready: boolean; rows: ActionRow[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("admin_attention_actions").select("item_id, action, snoozed_until, fingerprint, note, actor_email, created_at");
  if (error) return { ready: false, rows: [] };
  return { ready: true, rows: data as ActionRow[] };
}

async function loadPendingJoinRequests(): Promise<JoinRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_technician_applications");
  if (error) return []; // 0017 not run yet: nothing to flag.
  return (data as JoinRow[]).filter((r) => r.status === "pending");
}

function jobItems(jobs: Job[], now: number): AttentionItem[] {
  const items: AttentionItem[] = [];
  const L = ATTENTION_LIMITS;

  // Disputes: the customer did not confirm the work.
  for (const j of jobs.filter((j) => j.status === "disputed")) {
    items.push({
      id: `dispute:${j.id}`, kind: "dispute", priority: "urgent",
      title: `Dispute on ${j.code} · ${categoryLabel(j.category)}`,
      detail: `${j.customer_name} vs ${j.technician?.name ?? "technician"}${j.dispute_reason ? ` — “${j.dispute_reason}”` : ""}`,
      since: j.updated_at ?? j.created_at, href: jobHref(j.code),
      fingerprint: `disputed:${j.updated_at ?? j.created_at}`,
    });
  }

  // Unaccepted requests. A customer can send one request to several technicians
  // (0007), so group the pending rows by customer + category: one item per request.
  const groups = new Map<string, Job[]>();
  for (const j of jobs.filter((j) => j.status === "pending")) {
    const key = `${j.customer_id}:${j.category}`;
    groups.set(key, [...(groups.get(key) ?? []), j]);
  }
  for (const [key, js] of groups) {
    const first = js[0]!;
    if (now - Date.parse(first.created_at) < L.pendingMinutes * 60_000) continue;
    const sent = js.length === 1 ? `sent to ${first.technician?.name ?? "1 technician"}` : `sent to ${js.length} technicians`;
    items.push({
      id: `unaccepted:${key}`, kind: "unaccepted", priority: "urgent",
      title: `No technician has accepted ${categoryLabel(first.category).toLowerCase()} for ${first.customer_name}`,
      detail: `${first.code}${first.district ? ` · ${first.district}` : ""} · ${sent}`,
      since: first.created_at, href: jobHref(first.code),
      // Same oldest request = same problem; a new request after this one is accepted is new.
      fingerprint: `pending:${first.id}`,
    });
  }

  // Jobs under way with no progress.
  for (const j of jobs.filter((j) => UNDER_WAY.includes(j.status))) {
    const since = j.updated_at ?? j.created_at;
    const limitH = j.status === "awaiting_confirmation" ? L.confirmHours : L.stuckHours;
    if (now - Date.parse(since) < limitH * 3_600_000) continue;
    const status = JOB_STATUS_META[j.status].en;
    items.push({
      id: `stuck:${j.id}`, kind: "stuck", priority: "high",
      title: `${j.code} stuck at “${status}”`,
      detail: j.status === "awaiting_confirmation"
        ? `${j.customer_name} hasn't confirmed ${j.technician?.name ?? "the technician"}'s work`
        : `${j.technician?.name ?? "Technician"} · ${categoryLabel(j.category)} for ${j.customer_name}`,
      since, href: jobHref(j.code),
      fingerprint: `${j.status}:${since}`,
    });
  }
  return items;
}

function joinItems(rows: JoinRow[], now: number): AttentionItem[] {
  return rows
    .filter((r) => now - Date.parse(r.created_at) >= ATTENTION_LIMITS.joinRequestHours * 3_600_000)
    .map((r) => ({
      id: `join:${r.id}`, kind: "join_request" as const, priority: "high" as const,
      title: `${r.full_name} is waiting to join as a technician`,
      detail: [r.district, r.phone].filter(Boolean).join(" · ") || "Technician join request",
      since: r.created_at, href: "/join-requests",
      fingerprint: `pending:${r.updated_at ?? r.created_at}`,
    }));
}

/** Items this role may act on, most urgent (then oldest) first, split into shown and hidden. */
async function compute(role: AdminRole) {
  const now = Date.now();
  const [jobs, joins, actions] = await Promise.all([
    can(role, "jobs.manage") ? loadOpenJobs() : Promise.resolve([]),
    can(role, "verification.review") ? loadPendingJoinRequests() : Promise.resolve([]),
    loadActions(),
  ]);
  const all = [...jobItems(jobs, now), ...joinItems(joins, now)].sort(
    (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || Date.parse(a.since) - Date.parse(b.since),
  );
  const byId = new Map(actions.rows.map((a) => [a.item_id, a]));
  const items: AttentionItem[] = [];
  const hidden: HiddenAttentionItem[] = [];
  for (const item of all) {
    const a = byId.get(item.id);
    const stillHidden = a && (a.action === "snoozed" ? Date.parse(a.snoozed_until ?? "") > now : a.fingerprint === item.fingerprint);
    if (a && stillHidden) hidden.push({ ...item, hidden: { action: a.action, until: a.snoozed_until, note: a.note, by: a.actor_email, at: a.created_at } });
    else items.push(item);
  }
  return { items, hidden, actionsReady: actions.ready };
}

/** For the /attention page. */
export async function getAttentionItems() {
  const admin = await requirePermission("dashboard.view");
  return compute(admin.role);
}

/** For the sidebar badge. Never breaks a page: on any error the badge just doesn't show. */
export const getAttentionCount = cache(async (): Promise<number> => {
  try {
    const session = await getAdminSession();
    if (session.status !== "admin") return 0;
    return (await compute(session.admin.role)).items.length;
  } catch {
    return 0;
  }
});
