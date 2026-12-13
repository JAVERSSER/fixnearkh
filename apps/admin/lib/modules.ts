import {
  DEFAULT_CATEGORIES, JOB_SELECT, formatDate, liveFix, JOB_STATUS_META, KHR_PER_USD, ROLE_LABEL, ROLE_PERMISSIONS, SUBSCRIPTION_METHODS, VERIFICATION_META,
  splitCommission, subscriptionState, toJob, type AdminRole, type JobRow, type Permission, type SubscriptionState, type TechnicianRow,
} from "@fixnear/core";
import { MOCK_REQUIREMENTS, MOCK_VERIFICATION_QUEUE } from "@fixnear/mock-data";
import { createClient } from "@fixnear/supabase/server";
import type { Badge, Row } from "@/components/record-table";
import type { TechnicianLiveRow } from "./use-technician-live";
import { COMMISSION_RATE } from "./analytics";
import { getCurrentAdmin, requirePermission } from "./data";

/*
 * Data for the admin modules. Everything here is read from Supabase with the
 * same read access the dashboard uses, except Documents/Requirements (no
 * storage tables until Phase 2) and Admin users (no admin accounts until
 * admin sign-in exists) — those pages say so.
 */

type JobRowWithTech = JobRow & { technician?: { name: string } | null; updated_at?: string | null };

const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;
const money = (v: JobRow["amount"]) => (v == null ? 0 : Number(v));
const categoryLabel = (slug: string) => DEFAULT_CATEGORIES.find((c) => c.slug === slug)?.en ?? slug;
const IN_PROGRESS = ["accepted", "on_the_way", "arrived", "working", "awaiting_confirmation"];

async function loadJobs(): Promise<JobRowWithTech[]> {
  const supabase = await createClient();
  const rows: JobRowWithTech[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("jobs").select(JOB_SELECT).order("created_at", { ascending: false }).range(from, from + 999);
    if (error) throw new Error(`Supabase: could not load jobs — ${error.message}. Did you run supabase/migrations 0001–0004?`);
    rows.push(...(data as JobRowWithTech[]));
    if (data.length < 1000) return rows;
  }
}

async function loadTechnicians(): Promise<TechnicianRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("technicians").select("*").order("name");
  if (error) throw new Error(`Supabase: could not load technicians — ${error.message}`);
  return data as TechnicianRow[];
}

/* ---------------- Marketplace ---------------- */

export async function getCustomers() {
  await requirePermission("customers.manage");
  const jobs = await loadJobs();
  const by = new Map<string, JobRowWithTech[]>();
  for (const j of jobs) by.set(j.customer_id, [...(by.get(j.customer_id) ?? []), j]);
  const rows: Row[] = [...by.entries()].map(([id, js]) => {
    const done = js.filter((j) => j.status === "completed");
    const open = js.filter((j) => j.status === "pending" || IN_PROGRESS.includes(j.status)).length;
    return {
      id,
      name: js[0]!.customer_name,
      customerId: id,
      requests: js.length,
      open,
      completed: done.length,
      cancelled: js.filter((j) => j.status === "cancelled" && j.cancelled_by === "customer").length,
      spend: sum(done.map((j) => money(j.amount))),
      categories: [...new Set(js.map((j) => categoryLabel(j.category)))],
      districts: [...new Set(js.map((j) => j.district).filter((d): d is string => !!d))],
      lastRequest: js[0]!.created_at,
      state: done.length ? { label: "Paying", tone: "success" } : { label: "No spend yet", tone: "neutral" },
    };
  });
  return { rows, totals: { customers: rows.length, noSpend: rows.filter((r) => Number(r.completed) === 0).length, spend: sum(rows.map((r) => Number(r.spend))) } };
}

export type TechnicianMapPoint = {
  id: string; name: string; district: string; lat: number; lng: number; rating: number;
  workStatus: TechnicianRow["work_status"]; verification: Badge; categories: string[];
  locationUpdated: string | null; movedRecently: boolean;
  /** Where the pin was before its last move, if known (0019). */
  previous: { lat: number; lng: number; km: number } | null;
  /** The profile pin (lat/lng above are the live fix when there is a fresh one). */
  base: { lat: number; lng: number };
  /** Raw live columns (0020), so the map can keep updating them. */
  liveLat: number | null; liveLng: number | null; liveAt: string | null;
};

type LocationUpdateRow = { id: number; technician_id: string; old_lat: number | null; old_lng: number | null; lat: number; lng: number; created_at: string };

/** Straight-line distance in km. */
function km(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
const kmLabel = (d: number) => (d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`);

export async function getTechnicians() {
  await requirePermission("technicians.manage");
  const supabase = await createClient();
  const [techs, jobs, moves] = await Promise.all([
    loadTechnicians(),
    loadJobs(),
    // 0019: missing table = migration not run yet; the page still works without it.
    supabase.from("technician_location_updates").select("id, technician_id, old_lat, old_lng, lat, lng, created_at").order("created_at", { ascending: false }).limit(200),
  ]);
  const nameOf = new Map(techs.map((t) => [t.id, t.name]));
  const locationUpdates: Row[] = moves.error ? [] : (moves.data as LocationUpdateRow[]).map((m) => {
    const moved = m.old_lat != null && m.old_lng != null ? km(m.old_lat, m.old_lng, m.lat, m.lng) : null;
    return {
      id: String(m.id),
      when: m.created_at,
      technician: nameOf.get(m.technician_id) ?? m.technician_id,
      from: m.old_lat != null && m.old_lng != null ? `${m.old_lat},${m.old_lng}` : null,
      to: `${m.lat},${m.lng}`,
      distance: moved == null ? null : { label: kmLabel(moved), tone: moved >= 20 ? "warning" : "neutral" },
    };
  });
  const rows: Row[] = techs.map((t) => {
    const mine = jobs.filter((j) => j.technician_id === t.id);
    const done = mine.filter((j) => j.status === "completed");
    const v = VERIFICATION_META[t.verification_status];
    const work = { online: ["Online", "success"], busy: ["Busy", "warning"], away: ["Away", "neutral"], offline: ["Offline", "neutral"] }[t.work_status] as [string, "success"];
    return {
      id: t.id,
      name: t.name,
      district: t.district,
      location: `${t.lat},${t.lng}`,
      locationUpdated: (t as TechnicianRow & { location_updated_at?: string | null }).location_updated_at ?? null,
      categories: t.categories.map(categoryLabel),
      verification: { label: v.label, tone: v.tone },
      work: { label: work[0], tone: work[1] },
      rating: Number(t.rating),
      reviews: t.review_count,
      experience: t.years_experience,
      requests: mine.length,
      completed: done.length,
      value: sum(done.map((j) => money(j.amount))),
    };
  });
  const weekAgo = Date.now() - 7 * 86_400_000;
  const lastMove = new Map<string, LocationUpdateRow>();
  if (!moves.error) for (const m of moves.data as LocationUpdateRow[]) if (!lastMove.has(m.technician_id)) lastMove.set(m.technician_id, m);
  const mapPoints: TechnicianMapPoint[] = techs.map((t) => {
    const v = VERIFICATION_META[t.verification_status];
    const m = lastMove.get(t.id);
    const updated = (t as TechnicianRow & { location_updated_at?: string | null }).location_updated_at ?? null;
    const fix = liveFix(t);
    return {
      id: t.id,
      name: t.name,
      district: t.district,
      lat: fix?.location.lat ?? t.lat,
      lng: fix?.location.lng ?? t.lng,
      base: { lat: t.lat, lng: t.lng },
      liveLat: t.live_lat ?? null,
      liveLng: t.live_lng ?? null,
      liveAt: t.live_at ?? null,
      rating: Number(t.rating),
      workStatus: t.work_status,
      verification: { label: v.label, tone: v.tone },
      categories: t.categories.map(categoryLabel),
      locationUpdated: updated,
      movedRecently: !!updated && new Date(updated).getTime() >= weekAgo,
      previous: m && m.old_lat != null && m.old_lng != null ? { lat: m.old_lat, lng: m.old_lng, km: km(m.old_lat, m.old_lng, m.lat, m.lng) } : null,
    };
  });
  return {
    rows,
    mapPoints,
    locationUpdates,
    locationHistoryEnabled: !moves.error,
    totals: {
      movedThisWeek: new Set((moves.error ? [] : (moves.data as LocationUpdateRow[])).filter((m) => new Date(m.created_at).getTime() >= weekAgo).map((m) => m.technician_id)).size,
      total: techs.length,
      approved: techs.filter((t) => t.verification_status === "approved").length,
      online: techs.filter((t) => t.work_status === "online" || t.work_status === "busy").length,
      waiting: techs.filter((t) => ["submitted", "under_review", "more_info_required"].includes(t.verification_status)).length,
    },
  };
}

/** Each technician's work status and live columns (0020); just the status before that migration. */
async function loadTechnicianLive() {
  const supabase = await createClient();
  const full = await supabase.from("technicians").select("id, work_status, live_lat, live_lng, live_at");
  if (!full.error) return full.data as TechnicianLiveRow[];
  const basic = await supabase.from("technicians").select("id, work_status");
  return (basic.data ?? []) as TechnicianLiveRow[];
}

export async function getAllJobs() {
  await requirePermission("jobs.manage");
  const [jobs, technicianLive] = await Promise.all([loadJobs(), loadTechnicianLive()]);
  const count = (pred: (j: JobRowWithTech) => boolean) => jobs.filter(pred).length;
  return {
    jobs: jobs.map(toJob),
    technicianLive,
    totals: {
      total: jobs.length,
      pending: count((j) => j.status === "pending"),
      active: count((j) => IN_PROGRESS.includes(j.status)),
      completed: count((j) => j.status === "completed"),
      cancelled: count((j) => j.status === "cancelled"),
      disputed: count((j) => j.status === "disputed"),
    },
  };
}

/** "More demand than supply": over this many requests in 30 days per approved technician (or any with none). */
export const DEMAND_PER_TECHNICIAN = 3;

export async function getCategories() {
  await requirePermission("categories.manage");
  const [techs, jobs] = await Promise.all([loadTechnicians(), loadJobs()]);
  const monthAgo = Date.now() - 30 * 86_400_000;
  const rows: Row[] = DEFAULT_CATEGORIES.map((c) => {
    const js = jobs.filter((j) => j.category === c.slug);
    const done = js.filter((j) => j.status === "completed");
    const ts = techs.filter((t) => t.categories.includes(c.slug));
    const approved = ts.filter((t) => t.verification_status === "approved").length;
    const online = ts.filter((t) => t.work_status === "online" || t.work_status === "busy").length;
    const recent = js.filter((j) => new Date(j.created_at).getTime() >= monthAgo).length;
    const overDemand = recent > 0 && (approved === 0 || recent / approved > DEMAND_PER_TECHNICIAN);
    return {
      id: c.slug,
      name: c.en,
      km: c.km,
      slug: c.slug,
      technicians: ts.length,
      approved,
      online,
      requests: js.length,
      recent,
      // Flags for the filter chips (not shown as columns).
      nobodyOnline: online === 0 ? "yes" : "no",
      overDemand: overDemand ? "yes" : "no",
      noRequests: js.length === 0 ? "yes" : "no",
      completed: done.length,
      value: sum(done.map((j) => money(j.amount))),
      coverage: ts.some((t) => t.verification_status === "approved") ? { label: "Covered", tone: "success" } : { label: "No approved technician", tone: "warning" },
    };
  });
  return { rows };
}

/* ---------------- Verification (preview until Phase 2) ---------------- */

export async function getDocuments() {
  await requirePermission("verification.review");
  const docTone = { pending: "warning", accepted: "success", rejected: "danger" } as const;
  const rows: Row[] = MOCK_VERIFICATION_QUEUE.flatMap((a) =>
    a.documents.map((d) => ({
      id: d.id,
      technician: a.technicianName,
      categories: a.categories.map(categoryLabel),
      applicationId: a.id,
      requirement: d.requirement,
      file: d.fileName,
      type: d.kind.toUpperCase(),
      status: { label: d.status[0]!.toUpperCase() + d.status.slice(1), tone: docTone[d.status] },
      uploaded: d.uploadedAt,
      expires: d.expiresAt ?? null,
    })),
  );
  return { rows };
}

export async function getRequirements() {
  await requirePermission("verification.requirements");
  const rows: Row[] = MOCK_REQUIREMENTS.map((r) => ({
    id: r.id,
    name: r.name,
    rule: r.rule === "required" ? { label: "Required", tone: "danger" } : { label: "Conditional", tone: "warning" },
    categories: r.categories === "all" ? ["All categories"] : r.categories.map(categoryLabel),
    note: "note" in r ? (r.note ?? null) : null,
  }));
  return { rows, categories: DEFAULT_CATEGORIES.map((c) => c.en) };
}

/* ---------------- Finance ---------------- */

function commissionOf(value: number) {
  return splitCommission(value, COMMISSION_RATE);
}

export async function getTransactions() {
  await requirePermission("finance.view");
  const jobs = (await loadJobs()).filter((j) => j.amount != null && (j.status === "completed" || j.status === "awaiting_confirmation" || j.status === "disputed"));
  const rows: Row[] = jobs.map((j) => {
    const s = commissionOf(money(j.amount));
    const meta = JOB_STATUS_META[j.status];
    return {
      id: j.id,
      code: j.code,
      date: j.updated_at ?? j.created_at,
      customer: j.customer_name,
      technician: j.technician?.name ?? j.technician_id,
      category: categoryLabel(j.category),
      status: { label: meta.en, tone: meta.tone },
      value: s.serviceValue,
      commission: s.platformShare,
      cash: j.cash_received,
    };
  });
  const completed = jobs.filter((j) => j.status === "completed");
  return {
    rows,
    totals: {
      count: completed.length,
      value: sum(completed.map((j) => money(j.amount))),
      awaiting: jobs.filter((j) => j.status === "awaiting_confirmation").length,
      cashConfirmed: completed.filter((j) => j.cash_received).length,
    },
  };
}

/* ---------------- System ---------------- */

export async function getPermissionMatrix() {
  await requirePermission("admins.manage");
  const roles = Object.keys(ROLE_PERMISSIONS) as AdminRole[];
  const permissions = ROLE_PERMISSIONS.super_admin as Permission[];
  return { roles: roles.map((r) => ({ id: r, label: ROLE_LABEL[r], permissions: ROLE_PERMISSIONS[r] })), permissions };
}

export type AdminUserRow = { user_id: string; email: string; display_name: string; role: AdminRole; active: boolean; created_at: string; last_sign_in_at: string | null };

/** Admin accounts from public.admin_users (0008). The database refuses this unless the caller has admins.manage. */
export async function getAdmins() {
  const me = await requirePermission("admins.manage");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_admins");
  if (error) throw new Error(`Supabase: could not load admin users — ${error.message}. Did you run supabase/migrations/0008_admin_auth.sql?`);
  return { current: me, admins: data as AdminUserRow[] };
}

export async function getSettings() {
  await requirePermission("settings.manage");
  const has = (v: string | undefined) => !!v && v.trim().length > 0;
  const supabase = await createClient();
  const ping = await supabase.from("technicians").select("id", { count: "exact", head: true });
  return {
    platform: [
      { label: "Platform commission", value: `${COMMISSION_RATE}% of the final service price`, note: "Preview rate. Becomes editable when the commission_rules table lands (Phase 5)." },
      { label: "Currency", value: `USD, with KHR shown at ${KHR_PER_USD.toLocaleString("en-US")} ៛ per $1` },
      { label: "Payment method", value: "Cash to the technician after the job" },
      { label: "Service categories", value: `${DEFAULT_CATEGORIES.length} active` },
      { label: "Languages", value: "English, Khmer" },
    ],
    services: [
      { label: "Supabase database", ok: !ping.error, value: ping.error ? `Not reachable — ${ping.error.message}` : `Connected · ${ping.count ?? 0} technicians` },
      { label: "Supabase service key (server only)", ok: has(process.env.SUPABASE_SERVICE_ROLE_KEY), value: has(process.env.SUPABASE_SERVICE_ROLE_KEY) ? "Set" : "Not set" },
      { label: "Map style", ok: true, value: has(process.env.NEXT_PUBLIC_MAP_STYLE_URL) ? "Custom style URL" : "OpenFreeMap (default, no key)" },
      { label: "TURN server for calls", ok: has(process.env.CLOUDFLARE_TURN_KEY_ID) || has(process.env.TURN_SERVER_URL), value: has(process.env.CLOUDFLARE_TURN_KEY_ID) ? "Cloudflare" : has(process.env.TURN_SERVER_URL) ? "coturn" : "Not set in the admin app (calls are configured per app)" },
    ],
  };
}

/** Activity derived from the jobs table: requests, cancellations and the latest change on each job. */
export async function getActivity() {
  await requirePermission("audit.view");
  const jobs = await loadJobs();
  type Ev = Row & { at: string };
  const events: Ev[] = [];
  for (const j of jobs) {
    const category = categoryLabel(j.category);
    events.push({ id: `${j.id}:created`, at: j.created_at, when: j.created_at, actor: j.customer_name, role: "Customer", action: "Requested service", target: `${j.code} · ${j.title}`, category, detail: null });
    if (j.status === "cancelled" && j.cancelled_at) {
      const who = j.cancelled_by === "customer" ? [j.customer_name, "Customer", "Cancelled request"] : [j.technician?.name ?? j.technician_id, "Technician", "Declined job"];
      events.push({ id: `${j.id}:cancelled`, at: j.cancelled_at, when: j.cancelled_at, actor: who[0]!, role: who[1]!, action: who[2]!, target: j.code, category, detail: j.reject_reason ?? null });
    } else if (j.status !== "pending" && j.updated_at && j.updated_at !== j.created_at) {
      events.push({ id: `${j.id}:status`, at: j.updated_at, when: j.updated_at, actor: j.technician?.name ?? j.technician_id, role: "Technician", action: `Moved to ${JOB_STATUS_META[j.status].en}`, target: j.code, category, detail: j.amount != null ? `Final price $${money(j.amount).toFixed(2)}${j.cash_received ? " · cash received" : ""}` : null });
    }
  }
  events.sort((a, b) => (a.at < b.at ? 1 : -1));
  return { rows: events.slice(0, 500).map(({ at: _at, ...r }) => r as Row) };
}

/* ---------------- Dashboard ---------------- */

/**
 * With `category`, figures are for that category only: its jobs and the
 * technicians who offer it. "Jobs by category" always shows every category.
 */
export async function getDashboard(category: string | null = null) {
  await requirePermission("dashboard.view");
  const [allTechs, allJobs] = await Promise.all([loadTechnicians(), loadJobs()]);
  const techs = category ? allTechs.filter((t) => t.categories.includes(category)) : allTechs;
  const jobs = category ? allJobs.filter((j) => j.category === category) : allJobs;
  // For the Category dropdown: all-time jobs per category, biggest first.
  const counts = new Map<string, number>();
  for (const j of allJobs) counts.set(j.category, (counts.get(j.category) ?? 0) + 1);
  const categoryCounts = [...counts].sort((a, b) => b[1] - a[1]);
  const done = jobs.filter((j) => j.status === "completed");
  const cancelled = jobs.filter((j) => j.status === "cancelled");
  const value = sum(done.map((j) => money(j.amount)));
  const owed = commissionOf(sum(done.filter((j) => j.cash_received).map((j) => money(j.amount)))).platformShare;

  // Last 6 calendar months (UTC), oldest first, including empty months.
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1)));
  const trend = months.map((m) => {
    const key = m.toISOString().slice(0, 7);
    const inMonth = done.filter((j) => (j.updated_at ?? j.created_at).slice(0, 7) === key);
    return { month: new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(m), value: sum(inMonth.map((j) => money(j.amount))) };
  });
  const thisMonth = now.toISOString().slice(0, 7);
  const monthJobs = allJobs.filter((j) => j.created_at.slice(0, 7) === thisMonth);
  const byCategory = DEFAULT_CATEGORIES.map((c) => ({ category: c.en, jobs: monthJobs.filter((j) => j.category === c.slug).length }))
    .filter((c) => c.jobs > 0)
    .sort((a, b) => b.jobs - a.jobs);

  return {
    stats: {
      totalCustomers: new Set(jobs.map((j) => j.customer_id)).size,
      totalTechnicians: techs.length,
      approvedTechnicians: techs.filter((t) => t.verification_status === "approved").length,
      pendingVerification: techs.filter((t) => ["submitted", "under_review", "more_info_required"].includes(t.verification_status)).length,
      onlineTechnicians: techs.filter((t) => t.work_status === "online" || t.work_status === "busy").length,
      activeJobs: jobs.filter((j) => IN_PROGRESS.includes(j.status)).length,
      completedJobs: done.length,
      cancelledJobs: cancelled.length,
      disputedJobs: jobs.filter((j) => j.status === "disputed").length,
      transactionValue: value,
      platformCommission: commissionOf(value).platformShare,
      outstandingCommission: owed,
    },
    cancellations: {
      total: cancelled.length,
      byCustomer: cancelled.filter((j) => j.cancelled_by === "customer").length,
      byTechnician: cancelled.filter((j) => j.cancelled_by === "technician").length,
      taken: cancelled.filter((j) => j.cancelled_by === "system").length,
    },
    trend,
    byCategory,
    category,
    categoryCounts,
    totalJobs: allJobs.length,
    recentJobs: jobs.slice(0, 10).map(toJob),
  };
}

const AUDIT_ACTION: Record<string, string> = {
  "admin.signed_in": "Signed in",
  "admin.added": "Added admin",
  "admin.role_changed": "Changed role",
  "admin.removed": "Removed admin",
  "admin.granted": "Granted role (setup)",
  "technician.application_approved": "Approved technician",
  "technician.application_rejected": "Rejected technician",
  "subscription.payment_recorded": "Recorded subscription payment",
  "subscription.paid_online": "Subscription paid online",
  "chat.viewed": "Opened a chat",
  "rewards.top_n_changed": "Changed number of reward winners",
  "attention.snoozed": "Snoozed item",
  "attention.handled": "Marked item handled",
  "attention.cleared": "Brought item back",
};

/** Filter groups for the Admin actions table, by action prefix. */
export const AUDIT_GROUPS = ["Sign-ins", "Admin access", "Technicians", "Subscriptions", "Needs attention", "Chats", "Other"] as const;
function auditGroup(action: string): (typeof AUDIT_GROUPS)[number] {
  if (action === "admin.signed_in") return "Sign-ins";
  if (action.startsWith("admin.")) return "Admin access";
  if (action.startsWith("technician.")) return "Technicians";
  if (action.startsWith("subscription.")) return "Subscriptions";
  if (action.startsWith("chat.")) return "Chats";
  if (action.startsWith("attention.")) return "Needs attention";
  return "Other";
}
const roleName = (r: unknown) => (typeof r === "string" && r in ROLE_LABEL ? ROLE_LABEL[r as AdminRole] : null);

/** Admin actions from public.admin_audit_log (0008). Readable only with audit.view (RLS). */
export async function getAdminAudit() {
  await requirePermission("audit.view");
  const supabase = await createClient();
  const { data, error } = await supabase.from("admin_audit_log").select("id, actor_email, action, target, detail, created_at").order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error(`Supabase: could not load the admin audit log — ${error.message}. Did you run supabase/migrations/0008_admin_auth.sql?`);
  const rows: Row[] = (data as { id: number; actor_email: string | null; action: string; target: string | null; detail: Record<string, unknown>; created_at: string }[]).map((e) => {
    const from = roleName(e.detail.from), to = roleName(e.detail.to) ?? roleName(e.detail.role);
    return {
      id: String(e.id),
      when: e.created_at,
      actor: e.actor_email ?? "—",
      action: AUDIT_ACTION[e.action] ?? e.action,
      group: auditGroup(e.action),
      target: e.target,
      detail: from && to ? `${from} → ${to}` : (to ?? (typeof e.detail.note === "string" ? e.detail.note : typeof e.detail.reason === "string" ? e.detail.reason : null)),
    };
  });
  return { rows };
}

/* ---------------- Subscriptions ---------------- */

type SubscriptionStatusRow = { technician_id: string; name: string; district: string; verification_status: string; paid_until: string | null; total_paid: number | string; payments: number; last_paid_at: string | null };
type SubscriptionPaymentRow = { id: number; technician_id: string; months: number; amount: number | string; method: string; period_start: string; period_end: string; note: string; recorded_by: string | null; created_at: string; discount?: number | string | null; discount_label?: string | null };
type DiscountBalanceRow = { technician_id: string; name: string; district: string; owed: number | string; discounts: number | string; oldest: string | null; paid_out: number | string; last_payout_at: string | null };
export type DiscountBalance = { technicianId: string; name: string; district: string; owed: number; discounts: number; oldest: string | null; paidOut: number; lastPayoutAt: string | null };
type SubscriptionCheckoutRow = { tran_id: string; technician_id: string; months: number; amount: number | string; currency: string; status: "pending" | "paid" | "failed"; apv: string | null; created_at: string; paid_at: string | null };

/** A technician paid online through ABA PayWay (0016) rather than staff recording it. */
const isOnline = (p: SubscriptionPaymentRow) => p.method === "aba" && p.recorded_by === null;

/** Checkouts still "pending" after the QR's 15-minute lifetime were abandoned. */
const CHECKOUT_LIFETIME_MS = 15 * 60_000;
function checkoutBadge(c: SubscriptionCheckoutRow): Badge {
  if (c.status === "paid") return { label: "Paid", tone: "success" };
  if (c.status === "failed") return { label: "Failed", tone: "danger" };
  return Date.now() - new Date(c.created_at).getTime() > CHECKOUT_LIFETIME_MS + 60_000
    ? { label: "Expired", tone: "neutral" }
    : { label: "Waiting for payment", tone: "warning" };
}

const SUBSCRIPTION_BADGE: Record<SubscriptionState, (daysLeft: number | null) => Badge> = {
  active: () => ({ label: "Active", tone: "success" }),
  expiring: (d) => ({ label: `Expires in ${d} day${d === 1 ? "" : "s"}`, tone: "warning" }),
  expired: () => ({ label: "Expired", tone: "danger" }),
  never: () => ({ label: "Not subscribed", tone: "neutral" }),
};

/** Every technician's $5/month subscription, from 0013_technician_subscriptions.sql. */
export async function getSubscriptions() {
  await requirePermission("finance.view");
  const supabase = await createClient();
  const [status, payments, checkouts, cats, balances] = await Promise.all([
    supabase.rpc("technician_subscription_status"),
    supabase.from("technician_subscription_payments").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("subscription_checkouts").select("tran_id, technician_id, months, amount, currency, status, apv, created_at, paid_at").order("created_at", { ascending: false }).limit(200),
    // For the Category filter. If it can't be read, the tables just have no categories.
    supabase.from("technicians").select("id, categories"),
    // What FixNear owes technicians for customer discounts (0028). Missing function = not run yet: no card.
    supabase.rpc("discount_balances"),
  ]);
  const hint = "Did you run supabase/migrations/0013_technician_subscriptions.sql?";
  if (status.error) throw new Error(`Supabase: could not load subscriptions — ${status.error.message}. ${hint}`);
  if (payments.error) throw new Error(`Supabase: could not load subscription payments — ${payments.error.message}. ${hint}`);

  const techs = status.data as SubscriptionStatusRow[];
  const name = new Map(techs.map((t) => [t.technician_id, t.name]));
  const categoriesOf = new Map<string, string[]>(cats.error ? [] : (cats.data as { id: string; categories: string[] | null }[]).map((t) => [t.id, (t.categories ?? []).map(categoryLabel)]));
  const method = new Map<string, string>(SUBSCRIPTION_METHODS.map((m) => [m.value, m.label]));
  const states = techs.map((t) => ({ t, ...subscriptionState(t.paid_until) }));

  const rows: Row[] = states.map(({ t, state, daysLeft }) => ({
    id: t.technician_id,
    technician: t.name,
    district: t.district,
    categories: categoriesOf.get(t.technician_id) ?? [],
    verification: VERIFICATION_META[t.verification_status as keyof typeof VERIFICATION_META]?.label ?? t.verification_status,
    state: SUBSCRIPTION_BADGE[state](daysLeft),
    paidUntil: t.paid_until,
    payments: Number(t.payments),
    totalPaid: Number(t.total_paid),
    lastPaid: t.last_paid_at,
  }));
  const history: Row[] = (payments.data as SubscriptionPaymentRow[]).map((p) => ({
    id: String(p.id),
    when: p.created_at,
    technician: name.get(p.technician_id) ?? p.technician_id,
    categories: categoriesOf.get(p.technician_id) ?? [],
    months: p.months,
    amount: Number(p.amount),
    discount: Number(p.discount ?? 0) > 0 ? Number(p.discount) : null,
    discountLabel: p.discount_label ?? null,
    method: method.get(p.method) ?? p.method,
    source: isOnline(p) ? { label: "Paid online · ABA", tone: "info" } : { label: "Recorded by staff", tone: "neutral" },
    period: `${formatDate(p.period_start)} → ${formatDate(p.period_end)}`,
    note: p.note || null,
  }));
  // Online payments (0016). Missing table = migration not run yet: show nothing rather than fail the page.
  const abaCheckouts: Row[] = checkouts.error ? [] : (checkouts.data as SubscriptionCheckoutRow[]).map((c) => ({
    id: c.tran_id,
    when: c.created_at,
    technician: name.get(c.technician_id) ?? c.technician_id,
    categories: categoriesOf.get(c.technician_id) ?? [],
    months: c.months,
    amount: Number(c.amount),
    status: checkoutBadge(c),
    tranId: c.tran_id,
    apv: c.apv,
    paidAt: c.paid_at,
  }));
  const paymentRows = payments.data as SubscriptionPaymentRow[];
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const count = (s: SubscriptionState) => states.filter((x) => x.state === s).length;

  return {
    rows,
    history,
    technicians: techs.map((t) => ({ id: t.technician_id, name: t.name, district: t.district, paidUntil: t.paid_until })),
    totals: {
      active: count("active") + count("expiring"),
      expiring: count("expiring"),
      lapsed: count("expired") + count("never"),
      thisMonth: sum(paymentRows.filter((p) => new Date(p.created_at).getTime() >= monthStart).map((p) => Number(p.amount))),
      thisMonthOnline: sum(paymentRows.filter((p) => isOnline(p) && new Date(p.created_at).getTime() >= monthStart).map((p) => Number(p.amount))),
    },
    abaCheckouts,
    abaEnabled: !checkouts.error,
    discountBalances: balances.error ? null : (balances.data as DiscountBalanceRow[]).map((b) => ({
      technicianId: b.technician_id,
      name: b.name,
      district: b.district,
      owed: Number(b.owed),
      discounts: Number(b.discounts),
      oldest: b.oldest,
      paidOut: Number(b.paid_out),
      lastPayoutAt: b.last_payout_at,
    })),
  };
}
