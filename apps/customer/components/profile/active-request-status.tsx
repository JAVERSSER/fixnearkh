"use client";

import Link from "next/link";
import { JOB_STATUS_META, type Job, type JobStatus } from "@fixnear/core";
import type { TranslationKey } from "@fixnear/ui/i18n";
import { StatusBadge, cn } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";

const HINTED: JobStatus[] = ["pending", "accepted", "on_the_way", "arrived", "working", "awaiting_confirmation"];
const hintKey = (s: JobStatus) => (HINTED.includes(s) ? (`status.hint.${s}` as TranslationKey) : null);

/**
 * Shown on a technician's profile above the contact buttons while the
 * customer already has an open request with them. Status follows the
 * technician's updates live (see LiveCustomerJobs on the page).
 */
export function ActiveRequestStatus({ job, className }: { job: Job; className?: string }) {
  const { t, locale } = useLocale();
  const hint = hintKey(job.status);
  const meta = JOB_STATUS_META[job.status];

  return (
    <div className={cn("rounded-xl border border-line bg-bg p-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs text-ink-muted">{t("status.yourRequest", { code: job.code })}</span>
        <StatusBadge tone={meta.tone}>{locale === "km" ? meta.km : meta.en}</StatusBadge>
      </div>
      <p className="mt-1.5 truncate text-sm font-medium text-ink">{job.title}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-muted">{t(hint)}</p>}
      <Link href="/bookings" className="mt-1.5 inline-block text-xs font-medium text-brand hover:underline">{t("status.viewBookings")}</Link>
    </div>
  );
}
