import Link from "next/link";
import { AlertTriangle, BadgeCheck, BriefcaseBusiness, CheckCircle2, CircleDollarSign, Clock, Landmark, Radio, ShieldCheck, Users, Wrench, XCircle } from "lucide-react";
import { VERIFICATION_META, formatCreatedAt, formatUsd, getCategory, type CategorySlug } from "@fixnear/core";
import { Card, CardHeader, EmptyState, PreviewBadge, StatCard, StatusBadge, buttonClasses } from "@fixnear/ui";
import { MiniBarChart, TrendChart } from "@fixnear/ui/charts";
import { AdminPage } from "@/components/admin-page";
import { PageHeader } from "@/components/page-header";
import { RecentJobsTable } from "@/components/recent-jobs-table";
import { UrlCategoryFilter } from "@/components/url-category-filter";
import { parseCategory } from "@/lib/analytics";
import { getVerificationQueue } from "@/lib/data";
import { getDashboard } from "@/lib/modules";

const n = (v: number) => v.toLocaleString("en-US");

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ category?: string | string[] }> }) {
  const selected = parseCategory((await searchParams).category);
  const [{ stats: s, cancellations, trend, byCategory, category, categoryCounts, totalJobs, recentJobs }, allQueue] = await Promise.all([getDashboard(selected), getVerificationQueue()]);
  const categoryName = category ? (getCategory(category as CategorySlug)?.en ?? category) : null;
  const queue = category ? allQueue.filter((a) => (a.categories as readonly string[]).includes(category)) : allQueue;

  return (
    <AdminPage title="Dashboard">
      <PageHeader
        title="Dashboard"
        description={categoryName ? `${categoryName} across Phnom Penh · its jobs and the technicians who offer it · all time, live` : "Marketplace health across Phnom Penh · all time, live"}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <UrlCategoryFilter path="/" value={category} counts={categoryCounts} total={totalJobs} />
            <Link href="/verification" className={buttonClasses({ size: "sm" })}><BadgeCheck className="size-4" /> Review applications</Link>
          </div>
        }
      />

      <section aria-label="Marketplace" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Customers" value={n(s.totalCustomers)} icon={<Users />} hint={categoryName ? `Requested ${categoryName.toLowerCase()}` : undefined} />
        <StatCard label="Technicians" value={n(s.totalTechnicians)} icon={<Wrench />} hint={categoryName ? `Offering ${categoryName.toLowerCase()}` : undefined} />
        <StatCard label="Approved technicians" value={n(s.approvedTechnicians)} icon={<ShieldCheck />} tone="brand" />
        <StatCard label="Pending verification" value={n(s.pendingVerification)} icon={<Clock />} tone="warning" />
        <StatCard label="Online now" value={n(s.onlineTechnicians)} icon={<Radio />} tone="brand" />
        <StatCard label="Active jobs" value={n(s.activeJobs)} icon={<BriefcaseBusiness />} />
      </section>
      <section aria-label="Jobs and finance" className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Completed jobs" value={n(s.completedJobs)} icon={<CheckCircle2 />} />
        <StatCard label="Cancelled jobs" value={n(s.cancelledJobs)} icon={<XCircle />} hint={`${n(cancellations.byCustomer)} by customers · ${n(cancellations.byTechnician)} declined · ${n(cancellations.taken)} taken by another`} />
        <StatCard label="Disputed jobs" value={n(s.disputedJobs)} icon={<AlertTriangle />} tone="danger" />
        <StatCard label="Service transaction value" value={formatUsd(s.transactionValue, { compact: true })} icon={<CircleDollarSign />} />
        <StatCard label="Platform commission" value={formatUsd(s.platformCommission, { compact: true })} icon={<Landmark />} tone="brand" />
        <StatCard label="Outstanding commission" value={formatUsd(s.outstandingCommission, { compact: true })} icon={<Clock />} tone="warning" />
      </section>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Service transaction value" description="Monthly, cash recorded on completion · last 6 months" />
          <div className="px-3 pb-3 pt-3">{s.completedJobs === 0 ? <EmptyState title="No completed jobs yet" description="Monthly value appears once technicians complete jobs." /> : <TrendChart data={trend} xKey="month" yKey="value" label="Service transaction value" />}</div>
        </Card>
        <Card>
          <CardHeader title="Jobs by category" description={categoryName ? "Requested this month · all categories, for comparison" : "Requested this month"} />
          <div className="px-3 pb-3 pt-3">{byCategory.length === 0 ? <EmptyState title="No requests this month" /> : <MiniBarChart data={byCategory} xKey="category" yKey="jobs" label="Jobs" money={false} layout="vertical" height={Math.max(160, byCategory.length * 34)} />}</div>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 min-[1600px]:grid-cols-3">
        <Card className="min-w-0 min-[1600px]:col-span-2">
          <CardHeader title={categoryName ? `Recent ${categoryName.toLowerCase()} jobs` : "Recent jobs"} />
          <RecentJobsTable jobs={recentJobs} />
        </Card>
        <Card>
          <CardHeader title={<span className="inline-flex items-center gap-2">Verification queue <PreviewBadge /></span>} description="Sample applications until registration is built (Phase 2)" action={<Link href="/verification" className="text-xs font-medium text-brand hover:underline">Open</Link>} />
          <ul className="divide-y divide-line">
            {queue.length === 0 && <li className="px-4 py-6 text-center text-xs text-ink-subtle sm:px-5">No {categoryName?.toLowerCase()} applications in the queue.</li>}
            {queue.map((a) => (
              <li key={a.id}>
                <Link href={`/verification?id=${a.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-bg sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">{a.technicianName}</p>
                    <p className="text-2xs text-ink-subtle">{a.district} · {formatCreatedAt(a.submittedAt)}</p>
                  </div>
                  <StatusBadge tone={VERIFICATION_META[a.status].tone}>{VERIFICATION_META[a.status].label}</StatusBadge>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </AdminPage>
  );
}
