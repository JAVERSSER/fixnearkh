import Link from "next/link";
import { BarChart3, CheckCircle2, CircleDollarSign, Inbox, Landmark, Percent, Radio, ShieldCheck, Star, Wrench, XCircle } from "lucide-react";
import { formatUsd } from "@fixnear/core";
import { Card, CardHeader, EmptyState, StatCard, cn } from "@fixnear/ui";
import { MiniBarChart, TrendChart } from "@fixnear/ui/charts";
import { AdminPage } from "@/components/admin-page";
import { PageHeader } from "@/components/page-header";
import { UrlCategoryFilter } from "@/components/url-category-filter";
import { COMMISSION_RATE, RANGES, getAnalytics, parseCategory, parseRange } from "@/lib/analytics";
import { getCategory, type CategorySlug } from "@fixnear/core";

const n = (v: number) => v.toLocaleString("en-US");
const pct = (v: number | null) => (v == null ? "—" : `${v}%`);

function RangePicker({ value, category }: { value: number; category: string | null }) {
  return (
    <nav aria-label="Time range" className="inline-flex rounded-xl border border-line bg-surface p-1">
      {RANGES.map((r) => (
        <Link
          key={r}
          href={`/analytics?range=${r}${category ? `&category=${encodeURIComponent(category)}` : ""}`}
          aria-current={r === value ? "page" : undefined}
          className={cn("rounded-lg px-3 py-1.5 text-xs font-medium transition-colors", r === value ? "bg-brand text-white" : "text-ink-muted hover:text-ink")}
        >
          {r} days
        </Link>
      ))}
    </nav>
  );
}

function NoData({ text = "No jobs in this period yet." }: { text?: string }) {
  return <EmptyState className="py-10" icon={<BarChart3 />} title="Nothing to show" description={text} />;
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string | string[]; category?: string | string[] }> }) {
  const params = await searchParams;
  const range = parseRange(params.range);
  const a = await getAnalytics(range, parseCategory(params.category));
  const categoryName = a.category ? (getCategory(a.category as CategorySlug)?.en ?? a.category) : null;
  const c = a.current;
  const empty = c.requests === 0;
  const fromLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(a.from));

  return (
    <AdminPage title="Analytics">
      <PageHeader
        title="Analytics"
        preview={false}
        description={`Live from Supabase · ${categoryName ? `${categoryName} jobs` : "jobs"} requested since ${fromLabel} (UTC) · changes compare with the ${range} days before`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <UrlCategoryFilter path="/analytics" params={{ range: String(range) }} value={a.category} counts={a.categoryCounts} total={a.totalRequests} />
            <RangePicker value={range} category={a.category} />
          </div>
        }
      />

      <section aria-label="Demand" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Requests" value={n(c.requests)} icon={<Inbox />} delta={a.deltas.requests} hint={`${n(c.pending)} pending · ${n(c.inProgress)} in progress`} />
        <StatCard label="Completed jobs" value={n(c.completed)} icon={<CheckCircle2 />} tone="brand" delta={a.deltas.completed} />
        <StatCard label="Completion rate" value={pct(c.completionRate)} icon={<Percent />} hint="Completed ÷ (completed + cancelled)" />
        <StatCard label="Cancellation rate" value={pct(c.cancellationRate)} icon={<XCircle />} tone={c.cancellationRate != null && c.cancellationRate >= 25 ? "danger" : "default"} hint={`${n(c.cancelled)} cancelled · ${n(c.disputed)} disputed`} />
        <StatCard label="Service value" value={formatUsd(c.value, { compact: c.value >= 10_000 })} icon={<CircleDollarSign />} delta={a.deltas.value} hint={c.avgValue != null ? `${formatUsd(c.avgValue)} per completed job` : "From completed jobs"} />
        <StatCard label="Platform commission" value={formatUsd(c.commission, { compact: c.commission >= 10_000 })} icon={<Landmark />} tone="brand" hint={`Estimated at ${COMMISSION_RATE}% · cash confirmed on ${pct(c.cashConfirmedRate)}`} />
      </section>

      <section aria-label="Supply" className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Technicians" value={n(a.supply.total)} icon={<Wrench />} hint={categoryName ? `Offering ${categoryName.toLowerCase()}` : undefined} />
        <StatCard label="Approved" value={n(a.supply.approved)} icon={<ShieldCheck />} tone="brand" hint={a.supply.total ? `${Math.round((a.supply.approved / a.supply.total) * 100)}% of technicians` : undefined} />
        <StatCard label="Open for work now" value={n(a.supply.online)} icon={<Radio />} tone="brand" hint="Online or busy" />
        <StatCard label="Average rating" value={a.supply.avgRating == null ? "—" : `${a.supply.avgRating} ★`} icon={<Star />} hint={a.supply.newReviews ? `${n(a.supply.newReviews)} new reviews · ${a.supply.newReviewsAvg} ★ average` : "No new reviews in this period"} />
      </section>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader title="Requests per day" description="Every service request, by the day it was sent" />
          <div className="px-3 pb-3 pt-3">{empty ? <NoData /> : <TrendChart data={a.daily} xKey="day" yKey="requests" label="Requests" money={false} />}</div>
        </Card>
        <Card className="min-w-0">
          <CardHeader title="Service value per day" description="Final price of jobs that ended up completed, by request day" />
          <div className="px-3 pb-3 pt-3">{c.completed === 0 ? <NoData text="No completed jobs in this period yet." /> : <TrendChart data={a.daily} xKey="day" yKey="value" label="Service value" />}</div>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card className="min-w-0">
          <CardHeader title="Jobs by category" description={categoryName ? "All categories, for comparison" : undefined} />
          <div className="px-3 pb-3 pt-3">{a.totalRequests === 0 ? <NoData /> : <MiniBarChart data={a.byCategory} xKey="category" yKey="jobs" label="Jobs" money={false} layout="vertical" height={Math.max(160, a.byCategory.length * 34)} />}</div>
        </Card>
        <Card className="min-w-0">
          <CardHeader title="Jobs by district" />
          <div className="px-3 pb-3 pt-3">{empty ? <NoData /> : <MiniBarChart data={a.byDistrict} xKey="district" yKey="jobs" label="Jobs" money={false} layout="vertical" height={Math.max(160, a.byDistrict.length * 34)} />}</div>
        </Card>
        <Card className="min-w-0">
          <CardHeader title="Where jobs stand now" description="Current status of this period's requests" />
          <div className="px-3 pb-3 pt-3">{empty ? <NoData /> : <MiniBarChart data={a.byStatus} xKey="status" yKey="jobs" label="Jobs" money={false} layout="vertical" height={Math.max(160, a.byStatus.length * 34)} />}</div>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader title="Top technicians" description="Ranked by completed jobs in this period" />
          {a.topTechnicians.length === 0 ? (
            <NoData />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-y border-line bg-bg text-2xs font-medium uppercase tracking-wide text-ink-subtle">
                    <th scope="col" className="px-4 py-2 sm:px-5">Technician</th>
                    <th scope="col" className="px-3 py-2 text-right">Requests</th>
                    <th scope="col" className="px-3 py-2 text-right">Completed</th>
                    <th scope="col" className="px-3 py-2 text-right">Declined</th>
                    <th scope="col" className="px-3 py-2 text-right">Service value</th>
                    <th scope="col" className="px-4 py-2 text-right sm:px-5">Rating</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {a.topTechnicians.map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-2.5 sm:px-5">
                        <p className="font-medium text-ink">{t.name}</p>
                        {t.district && <p className="text-2xs text-ink-subtle">{t.district}</p>}
                      </td>
                      <td className="tabular px-3 py-2.5 text-right">{n(t.requests)}</td>
                      <td className="tabular px-3 py-2.5 text-right font-medium">{n(t.completed)}</td>
                      <td className="tabular px-3 py-2.5 text-right text-ink-muted">{n(t.declined)}</td>
                      <td className="tabular px-3 py-2.5 text-right">{formatUsd(t.value)}</td>
                      <td className="tabular px-4 py-2.5 text-right text-ink-muted sm:px-5">{t.rating ? `${t.rating.toFixed(1)} ★` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="min-w-0">
          <CardHeader title="Cancellations" description={`${n(c.cancelled)} in this period`} />
          {c.cancelled === 0 ? (
            <NoData text="No cancelled jobs in this period." />
          ) : (
            <div className="px-4 pb-4 sm:px-5">
              <dl className="grid grid-cols-3 gap-2 text-center">
                {[
                  ["By customer", a.cancellations.byCustomer],
                  ["Declined by technician", a.cancellations.byTechnician],
                  ["Other", a.cancellations.other],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-bg px-2 py-3">
                    <dd className="tabular text-lg font-semibold text-ink">{n(value as number)}</dd>
                    <dt className="mt-0.5 text-2xs text-ink-muted">{label}</dt>
                  </div>
                ))}
              </dl>
              <h3 className="mb-2 mt-5 text-xs font-semibold text-ink">Top reasons</h3>
              {a.cancellations.reasons.length === 0 ? (
                <p className="text-xs text-ink-subtle">No reasons recorded.</p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {a.cancellations.reasons.map((r) => (
                    <li key={r.reason}>
                      <div className="flex items-baseline justify-between gap-3 text-xs">
                        <span className="min-w-0 truncate text-ink" title={r.reason}>{r.reason}</span>
                        <span className="tabular shrink-0 text-ink-muted">{n(r.count)}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken" aria-hidden>
                        <div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(4, (r.count / c.cancelled) * 100)}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Card>
      </div>
    </AdminPage>
  );
}
