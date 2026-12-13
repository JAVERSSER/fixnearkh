import type { ReactNode } from "react";
import { CalendarClock, Clock, MapPin } from "lucide-react";
import { JOB_STATUS_META, formatCreatedAt, formatDateTime, formatDistance, formatUsd, type Job, type Locale } from "@fixnear/core";
import { cn } from "../lib/cn";
import { CategoryIcon } from "./category-icon";
import { StatusBadge } from "./status-badge";

type Props = {
  job: Job;
  locale?: Locale;
  /** Whose name to show as the counterpart. */
  perspective: "customer" | "technician";
  actions?: ReactNode;
  /** Extra content between the header and the meta row (e.g. request details). */
  details?: ReactNode;
  highlight?: boolean;
  className?: string;
};

export function JobCard({ job, locale = "en", perspective, actions, details, highlight, className }: Props) {
  const meta = JOB_STATUS_META[job.status];
  const counterpart = perspective === "technician" ? job.customerName : job.technicianName;
  return (
    <article className={cn("flex flex-col rounded-xl border bg-surface shadow-card", highlight ? "border-brand/40" : "border-line", className)}>
      <div className="flex items-start gap-3 p-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-mint-soft text-brand">
          <CategoryIcon slug={job.category} className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="text-2xs font-medium tabular text-ink-subtle">{job.code}</span>
            <StatusBadge tone={meta.tone}>{locale === "km" ? meta.km : meta.en}</StatusBadge>
          </div>
          <h3 className="mt-1 break-words text-sm font-semibold leading-snug text-ink">{job.title}</h3>
          <p className="mt-0.5 text-xs text-ink-muted">{counterpart}</p>
          <p className="mt-1 flex items-center gap-1 text-2xs tabular text-ink-subtle">
            <Clock className="size-3 shrink-0" aria-hidden />
            {locale === "km" ? "បានបង្កើត" : "Created"} <time dateTime={job.createdAt}>{formatCreatedAt(job.createdAt, locale)}</time>
          </p>
        </div>
      </div>
      {details}
      <dl className="grid grid-cols-1 gap-x-3 gap-y-2 border-t border-line px-4 py-3 text-xs sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <div className="flex min-w-0 items-center gap-1.5 text-ink-muted">
          <MapPin className="size-3.5 shrink-0" aria-hidden />
          <dt className="sr-only">Location</dt>
          <dd className="min-w-0 break-words sm:truncate">{job.district} · {formatDistance(job.distanceKm)}</dd>
        </div>
        <div className="flex min-w-0 items-center gap-1.5 text-ink-muted">
          <CalendarClock className="size-3.5 shrink-0" aria-hidden />
          <dt className="sr-only">Scheduled</dt>
          <dd className="min-w-0 break-words sm:truncate">{formatDateTime(job.scheduledFor, locale)}</dd>
        </div>
        <div className="sm:text-right">
          <dt className="sr-only">Amount</dt>
          <dd className="font-semibold tabular text-ink">{job.amount !== null ? `${formatUsd(job.amount)} · ${locale === "km" ? "សាច់ប្រាក់" : "Cash"}` : <span className="font-normal text-ink-subtle">{locale === "km" ? "តម្លៃនៅពេលបញ្ចប់" : "Price on completion"}</span>}</dd>
        </div>
      </dl>
      {actions && <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3">{actions}</div>}
    </article>
  );
}
