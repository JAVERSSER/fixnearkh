import { DEFAULT_CATEGORIES, JOB_STATUS_META, splitCommission, type JobStatus } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";
import { requirePermission } from "./data";

export const RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof RANGES)[number];
export const parseRange = (v: string | string[] | undefined): RangeDays => {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return (RANGES as readonly number[]).includes(n) ? (n as RangeDays) : 30;
};

/** A known category slug from ?category=, or null for all categories. */
export const parseCategory = (v: string | string[] | undefined): string | null => {
  const slug = Array.isArray(v) ? v[0] : v;
  return slug && DEFAULT_CATEGORIES.some((c) => c.slug === slug) ? slug : null;
};

/** Preview rate until a commission_rules table exists (Phase 5). */
export const COMMISSION_RATE = 10;

type JobFact = {
  id: string;
  status: JobStatus;
  category: string;
  district: string | null;
  amount: number | string | null;
  cash_received: boolean;
  created_at: string;
  cancelled_by: "customer" | "technician" | null;
  reject_reason: string | null;
  technician_id: string;
};
type TechFact = {
  id: string;
  name: string;
  district: string;
  verification_status: string;
  work_status: "online" | "busy" | "away" | "offline";
  rating: number | string;
  review_count: number;
  categories: string[] | null;
};

const DAY = 24 * 60 * 60 * 1000;
const IN_PROGRESS: JobStatus[] = ["accepted", "on_the_way", "arrived", "working", "awaiting_confirmation"];
const money = (v: JobFact["amount"]) => (v == null ? 0 : Number(v));
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const round2 = (v: number) => Math.round(v * 100) / 100;
/** % change vs the previous period; undefined when there's nothing to compare with. */
const delta = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : undefined);
const categoryLabel = (slug: string) => DEFAULT_CATEGORIES.find((c) => c.slug === slug)?.en ?? slug;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const dayLabel = (key: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${key}T00:00:00Z`));

function countBy<T>(xs: T[], key: (x: T) => string) {
  const m = new Map<string, number>();
  for (const x of xs) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

/** Supabase caps a response at 1,000 rows: page through everything in the window. */
async function loadJobs(since: string) {
  const supabase = await createClient();
  const rows: JobFact[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("jobs")
      .select("id, status, category, district, amount, cash_received, created_at, cancelled_by, reject_reason, technician_id")
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`Supabase: could not load jobs for analytics — ${error.message}. Did you run supabase/migrations 0001–0004?`);
    rows.push(...(data as JobFact[]));
    if (data.length < 1000) return rows;
  }
}

function summarize(jobs: JobFact[]) {
  const completed = jobs.filter((j) => j.status === "completed");
  const cancelled = jobs.filter((j) => j.status === "cancelled");
  const closed = completed.length + cancelled.length;
  const value = round2(sum(completed.map((j) => money(j.amount))));
  return {
    requests: jobs.length,
    completed: completed.length,
    cancelled: cancelled.length,
    disputed: jobs.filter((j) => j.status === "disputed").length,
    inProgress: jobs.filter((j) => IN_PROGRESS.includes(j.status)).length,
    pending: jobs.filter((j) => j.status === "pending").length,
    completionRate: closed ? Math.round((completed.length / closed) * 100) : null,
    cancellationRate: jobs.length ? Math.round((cancelled.length / jobs.length) * 100) : null,
    value,
    avgValue: completed.length ? round2(value / completed.length) : null,
    commission: splitCommission(value, COMMISSION_RATE).platformShare,
    cashConfirmedRate: completed.length ? Math.round((completed.filter((j) => j.cash_received).length / completed.length) * 100) : null,
  };
}

/**
 * With `category`, everything is for that category only: jobs in it, and
 * technicians who offer it (supply, ratings, new reviews). "Jobs by category"
 * always shows every category, as the overview to pick from.
 */
export async function getAnalytics(range: RangeDays, category: string | null = null) {
  await requirePermission("analytics.view");
  const now = new Date();
  // Whole UTC days: the window starts at midnight `range - 1` days ago, so "7 days" is today + the 6 before.
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (range - 1) * DAY);
  const prevStart = new Date(start.getTime() - range * DAY);

  const supabase = await createClient();
  const [all, techRes, reviewRes] = await Promise.all([
    loadJobs(prevStart.toISOString()),
    supabase.from("technicians").select("id, name, district, verification_status, work_status, rating, review_count, categories"),
    supabase.from("reviews").select("rating, created_at, technician_id").gte("created_at", start.toISOString()),
  ]);
  if (techRes.error) throw new Error(`Supabase: could not load technicians — ${techRes.error.message}`);
  if (reviewRes.error) throw new Error(`Supabase: could not load reviews — ${reviewRes.error.message}`);
  const allTechnicians = techRes.data as TechFact[];
  const technicians = category ? allTechnicians.filter((t) => t.categories?.includes(category)) : allTechnicians;
  const inCategory = new Set(technicians.map((t) => t.id));

  const periodJobs = all.filter((j) => new Date(j.created_at) >= start);
  // For the Category dropdown: jobs per category this period, biggest first.
  const categoryCounts = countBy(periodJobs, (j) => j.category);
  const jobs = category ? periodJobs.filter((j) => j.category === category) : periodJobs;
  const previous = all.filter((j) => new Date(j.created_at) < start && (!category || j.category === category));
  const cur = summarize(jobs);
  const prev = summarize(previous);

  // Daily series (every day present, including empty ones).
  const days: string[] = [];
  for (let t = start.getTime(); t <= now.getTime(); t += DAY) days.push(dayKey(new Date(t)));
  const perDay = new Map(days.map((d) => [d, { requests: 0, value: 0 }]));
  for (const j of jobs) {
    const d = perDay.get(j.created_at.slice(0, 10));
    if (!d) continue;
    d.requests += 1;
    if (j.status === "completed") d.value = round2(d.value + money(j.amount));
  }
  const daily = days.map((d) => ({ day: dayLabel(d), ...perDay.get(d)! }));

  const byCategory = countBy(periodJobs, (j) => categoryLabel(j.category)).map(([category, count]) => ({ category, jobs: count }));
  const districts = countBy(jobs, (j) => j.district?.trim() || "Not given");
  const byDistrict = (districts.length > 8 ? [...districts.slice(0, 7), ["Other", sum(districts.slice(7).map((d) => d[1]))] as const] : districts).map(([district, count]) => ({ district, jobs: count }));
  const byStatus = (Object.keys(JOB_STATUS_META) as JobStatus[])
    .map((s) => ({ status: JOB_STATUS_META[s].en, jobs: jobs.filter((j) => j.status === s).length }))
    .filter((s) => s.jobs > 0);

  const cancelledJobs = jobs.filter((j) => j.status === "cancelled");
  const cancellations = {
    byCustomer: cancelledJobs.filter((j) => j.cancelled_by === "customer").length,
    byTechnician: cancelledJobs.filter((j) => j.cancelled_by === "technician").length,
    other: cancelledJobs.filter((j) => !j.cancelled_by).length,
    reasons: countBy(cancelledJobs.filter((j) => j.reject_reason?.trim()), (j) => (j.reject_reason ?? "").split(" — ")[0]!.trim())
      .slice(0, 5)
      .map(([reason, count]) => ({ reason, count })),
  };

  const techById = new Map(allTechnicians.map((t) => [t.id, t]));
  const topTechnicians = countBy(jobs, (j) => j.technician_id)
    .map(([id, requests]) => {
      const mine = jobs.filter((j) => j.technician_id === id);
      const done = mine.filter((j) => j.status === "completed");
      const t = techById.get(id);
      return {
        id,
        name: t?.name ?? id,
        district: t?.district ?? "",
        rating: t ? Number(t.rating) : null,
        requests,
        completed: done.length,
        declined: mine.filter((j) => j.status === "cancelled" && j.cancelled_by === "technician").length,
        value: round2(sum(done.map((j) => money(j.amount)))),
      };
    })
    .sort((a, b) => b.completed - a.completed || b.value - a.value || b.requests - a.requests)
    .slice(0, 8);

  const reviews = (reviewRes.data as { rating: number; technician_id: string }[]).filter((r) => !category || inCategory.has(r.technician_id));
  const rated = technicians.filter((t) => t.review_count > 0);
  const supply = {
    total: technicians.length,
    approved: technicians.filter((t) => t.verification_status === "approved").length,
    online: technicians.filter((t) => t.work_status === "online" || t.work_status === "busy").length,
    avgRating: rated.length ? Math.round((sum(rated.map((t) => Number(t.rating) * t.review_count)) / sum(rated.map((t) => t.review_count))) * 10) / 10 : null,
    newReviews: reviews.length,
    newReviewsAvg: reviews.length ? Math.round((sum(reviews.map((r) => r.rating)) / reviews.length) * 10) / 10 : null,
  };

  return {
    range,
    category,
    categoryCounts,
    totalRequests: periodJobs.length,
    from: start.toISOString(),
    current: cur,
    deltas: {
      requests: delta(cur.requests, prev.requests),
      completed: delta(cur.completed, prev.completed),
      value: delta(cur.value, prev.value),
    },
    daily,
    byCategory,
    byDistrict,
    byStatus,
    cancellations,
    topTechnicians,
    supply,
  };
}
