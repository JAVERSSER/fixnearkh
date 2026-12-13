"use client";

import { useState, type ReactNode } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight, CircleDollarSign, CircleX, Wallet } from "lucide-react";
import { JOB_STATUS_META, formatCreatedAt, formatDateTime, formatUsd } from "@fixnear/core";
import { Card, CardHeader, PreviewBadge, StatCard, StatusBadge, cn } from "@fixnear/ui";
import { MiniBarChart } from "@fixnear/ui/charts";
import { useJobs, type BoardJob } from "./jobs/jobs-provider";

type Range = "week" | "month" | "year";
const RANGES: { value: Range; label: string }[] = [{ value: "week", label: "Week" }, { value: "month", label: "Month" }, { value: "year", label: "Year" }];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Local calendar day or month, so a 23:00 job isn't counted on the next day in UTC. */
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const monthKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`;

/**
 * The bars of the chosen period: a day each for a week (Mon–Sun) or month, a
 * month each for a year. `offset` 0 is the current period, -1 the one before.
 */
function periodBuckets(range: Range, offset: number): Date[] {
  const now = new Date();
  const out: Date[] = [];
  if (range === "week") {
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + offset * 7);
    for (let i = 0; i < 7; i++) out.push(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
  } else if (range === "month") {
    const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= last; d++) out.push(new Date(first.getFullYear(), first.getMonth(), d));
  } else {
    const year = now.getFullYear() + offset;
    for (let m = 0; m < 12; m++) out.push(new Date(year, m, 1));
  }
  return out;
}

/** "1 – 7 Dec 2026", "29 Nov – 5 Dec 2026", "29 Dec 2025 – 4 Jan 2026", "November 2026" or "2026". */
function periodLabel(range: Range, buckets: Date[]) {
  const first = buckets[0]!, last = buckets[buckets.length - 1]!;
  if (range === "year") return String(first.getFullYear());
  if (range === "month") return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(first);
  const fmt = (d: Date, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", opts).format(d);
  const end = fmt(last, { day: "numeric", month: "short", year: "numeric" });
  if (first.getFullYear() !== last.getFullYear()) return `${fmt(first, { day: "numeric", month: "short", year: "numeric" })} – ${end}`;
  if (first.getMonth() !== last.getMonth()) return `${fmt(first, { day: "numeric", month: "short" })} – ${end}`;
  return `${first.getDate()} – ${end}`;
}

/**
 * A total per bar, grouped by each job's scheduled date (jobs don't record a finish time).
 * `measure` gives what each job adds: its amount for service value, 1 for a job count.
 */
function totalsByBucket(jobs: BoardJob[], range: Range, buckets: Date[], measure: (j: BoardJob) => number) {
  const key = range === "year" ? monthKey : dayKey;
  const totals = new Map<string, number>();
  for (const j of jobs) {
    const k = key(new Date(j.scheduledFor));
    totals.set(k, (totals.get(k) ?? 0) + measure(j));
  }
  const label = (d: Date, i: number) => (range === "week" ? WEEKDAYS[i]! : range === "month" ? String(d.getDate()) : MONTHS[d.getMonth()]!);
  return buckets.map((d, i) => ({ day: label(d, i), value: totals.get(key(d)) ?? 0 }));
}

function RangeSwitch({ value, onChange, className }: { value: Range; onChange: (r: Range) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label="Period" className={cn("flex shrink-0 gap-0.5 rounded-lg bg-sunken p-0.5", className)}>
      {RANGES.map((r) => (
        <button
          key={r.value}
          type="button"
          role="radio"
          aria-checked={value === r.value}
          onClick={() => onChange(r.value)}
          className={cn("h-9 flex-1 rounded-md px-3 text-xs font-medium transition-colors sm:h-7 sm:flex-none sm:px-2.5", value === r.value ? "bg-surface text-ink shadow-sm" : "text-ink-subtle hover:text-ink")}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}

const arrowBtn = "flex size-9 shrink-0 sm:size-8 items-center justify-center rounded-md text-ink-muted transition-colors enabled:hover:bg-sunken enabled:hover:text-ink disabled:cursor-not-allowed disabled:opacity-30";

/** First moment of the chosen period and the first moment after it. */
function periodBounds(range: Range, buckets: Date[]) {
  const first = buckets[0]!, last = buckets[buckets.length - 1]!;
  const end = range === "year" ? new Date(first.getFullYear() + 1, 0, 1) : new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
  return { start: first.getTime(), end: end.getTime() };
}

/** Week/Month/Year switch plus ‹ › to step through earlier periods; never into the future. */
function PeriodFilter({ range, offset, label, onRange, onOffset }: { range: Range; offset: number; label: string; onRange: (r: Range) => void; onOffset: (o: number) => void }) {
  return (
    <Card className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <RangeSwitch value={range} onChange={onRange} className="w-full sm:w-auto" />
      {/* Phone: ‹ label › across the full width. Larger screens: label, then the arrows. */}
      <div className="flex items-center gap-1 sm:gap-2">
        <button type="button" aria-label={`Previous ${range}`} onClick={() => onOffset(offset - 1)} className={arrowBtn}><ChevronLeft className="size-4" /></button>
        <h2 aria-live="polite" className="min-w-0 flex-1 truncate text-center text-sm font-semibold text-ink sm:order-first sm:flex-none sm:pr-2">{label}</h2>
        {offset < 0 && (
          <button type="button" onClick={() => onOffset(0)} className="h-9 shrink-0 rounded-md border border-line px-2.5 text-xs font-medium text-brand hover:bg-mint-soft sm:h-7 sm:px-2">Today</button>
        )}
        <button type="button" aria-label={`Next ${range}`} disabled={offset >= 0} onClick={() => onOffset(Math.min(0, offset + 1))} className={arrowBtn}><ChevronRight className="size-4" /></button>
      </div>
    </Card>
  );
}

type Props = { subscriptionCard?: ReactNode; earnings: { month: number; commissionRate: number; outstandingCommission: number; settledCommission: number; weekly: { day: string; value: number }[] } };

type View = "value" | "done" | "cancelled" | "awaiting";
const VIEW_TEXT: Record<View, [title: string, description: string, empty: string]> = {
  value: ["Transactions", "Completed jobs by value, highest first. You keep the full amount.", "No completed jobs in this period."],
  done: ["Jobs done", "The work you finished, newest first, and whether the customer has confirmed it.", "No completed jobs in this period."],
  cancelled: ["Cancelled jobs", "Jobs cancelled in this period.", "No cancelled jobs in this period."],
  awaiting: ["Awaiting cash", "Completed jobs whose cash payment isn't confirmed yet.", "All cash in this period is confirmed."],
};

const PERIOD_NAME: Record<Range, [current: string, past: string]> = { week: ["This week", "That week"], month: ["This month", "That month"], year: ["This year", "That year"] };

/** Totals come from the signed-in technician's jobs for the chosen period; the page's `earnings` prop is no longer read. */
export function Earnings({ subscriptionCard }: Props) {
  const { jobs } = useJobs();
  const [range, setRange] = useState<Range>("month");
  const [offset, setOffset] = useState(0);
  const [view, setView] = useState<View>("value");
  /** Clicking the selected card again goes back to the default list. */
  const pick = (v: View) => () => setView((cur) => (cur === v ? "value" : v));
  const buckets = periodBuckets(range, offset);
  const { start, end } = periodBounds(range, buckets);
  const within = (iso: string | null | undefined) => { if (!iso) return false; const t = new Date(iso).getTime(); return t >= start && t < end; };

  const done = jobs
    .filter((j) => j.amount !== null && (j.status === "completed" || j.status === "awaiting_confirmation") && within(j.scheduledFor))
    .sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor));
  const cancelledJobs = jobs
    .filter((j) => j.status === "cancelled" && within(j.cancelledAt ?? j.scheduledFor))
    .sort((a, b) => (b.cancelledAt ?? b.scheduledFor).localeCompare(a.cancelledAt ?? a.scheduledFor));
  const cancelled = cancelledJobs.length;
  const value = done.reduce((a, j) => a + (j.amount ?? 0), 0);
  const awaitingJobs = done.filter((j) => !j.cashReceived);
  const cashPending = awaitingJobs.length;
  const byValue = [...done].sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0));
  const list = view === "cancelled" ? cancelledJobs : view === "awaiting" ? awaitingJobs : view === "value" ? byValue : done;
  const confirmed = done.filter((j) => j.status === "completed").length;
  const [listTitle, listDescription, listEmpty] = VIEW_TEXT[view];
  const showCount = view === "done";
  const chart = totalsByBucket(done, range, buckets, showCount ? () => 1 : (j) => j.amount ?? 0);
  const when = PERIOD_NAME[range][offset === 0 ? 0 : 1];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold tracking-tight sm:text-xl">Earnings</h1>
        <PreviewBadge />
      </div>
      <PeriodFilter range={range} offset={offset} label={periodLabel(range, buckets)} onRange={(r) => { setRange(r); setOffset(0); }} onOffset={setOffset} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Service value" value={formatUsd(value)} icon={<CircleDollarSign />} hint={`${when} · paid in cash`} selected={view === "value"} onSelect={pick("value")} />
        <StatCard label="Jobs done" value={done.length} icon={<CalendarCheck />} tone="brand" hint={when} selected={view === "done"} onSelect={pick("done")} />
        <StatCard label="Cancelled" value={cancelled} icon={<CircleX />} tone="warning" hint={when} selected={view === "cancelled"} onSelect={pick("cancelled")} />
        <StatCard label="Awaiting cash" value={cashPending} icon={<Wallet />} hint="Cash not confirmed" selected={view === "awaiting"} onSelect={pick("awaiting")} />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card>
          {showCount ? (
            <CardHeader title="Jobs done" description={`${done.length} job${done.length === 1 ? "" : "s"} · ${confirmed} confirmed by the customer`} />
          ) : (
            <CardHeader title="Service value" description={`${formatUsd(value)} from ${done.length} job${done.length === 1 ? "" : "s"}`} />
          )}
          <div className="px-3 pb-3 pt-2"><MiniBarChart data={chart} xKey="day" yKey="value" label={showCount ? "Jobs done" : "Service value"} height={220} /></div>
        </Card>
        <Card>
          <CardHeader title={listTitle} description={listDescription} />
          {list.length === 0 ? (
            <p className="px-4 pb-5 text-sm text-ink-muted sm:px-5">{listEmpty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {list.map((j) => view === "done" ? (
                <li key={j.id} className="flex items-start gap-3 px-4 py-3 sm:items-center sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">{j.title}</p>
                    <p className="truncate text-2xs text-ink-subtle">{j.customerName} · {j.district} · {formatDateTime(j.scheduledFor)}</p>
                  </div>
                  <StatusBadge tone={JOB_STATUS_META[j.status].tone}>{JOB_STATUS_META[j.status].en}</StatusBadge>
                </li>
              ) : (
                <li key={j.id} className="flex items-start gap-3 px-4 py-3 sm:items-center sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">{j.title}</p>
                    <p className="text-2xs text-ink-subtle">{j.code} · {formatDateTime(j.scheduledFor)}<span className="hidden sm:inline"> · Created {formatCreatedAt(j.createdAt)}</span></p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                    <p className="text-[13px] font-semibold tabular">
                      {j.amount !== null ? formatUsd(j.amount) : "—"}
                      {view === "value" && value > 0 && j.amount !== null && <span className="ml-1.5 text-2xs font-normal text-ink-subtle">{Math.round((j.amount / value) * 100)}%</span>}
                    </p>
                    {j.status === "cancelled" ? (
                      <StatusBadge tone="danger">Cancelled</StatusBadge>
                    ) : (
                      <StatusBadge tone={j.cashReceived ? "success" : "warning"}>{j.cashReceived ? "Cash received" : "Awaiting cash"}</StatusBadge>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {subscriptionCard}
    </div>
  );
}
