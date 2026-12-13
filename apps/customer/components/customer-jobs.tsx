"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MessageCircle, Phone, Star, XCircle } from "lucide-react";
import { canCustomerCancel, formatUsd, type Job, type JobStatus, type JobWithDetails, type LatLng } from "@fixnear/core";
import { EmptyState, JobCard, Stars, Tabs, buttonClasses } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { MobilePageHeader } from "./customer-shell";
import { CancelRequestDialog } from "./cancel-request-dialog";
import { WorkReport } from "./work-report";
import { ConfirmJob } from "./confirm-job";
import { RateJobDialog } from "./rate-job";
import { CustomerJobSteps } from "./customer-job-steps";
import { LiveTracking, TRACKED_STATUSES } from "./live-tracking";

/**
 * Three tabs, so a job only moves once: Active (sent or in progress) → Done
 * (the technician finished: waiting for you to confirm, a reported problem,
 * or confirmed) or Cancelled. The step tracker on each card shows where an
 * active job is. ?tab=completed&job=<id> (from the "job finished" alert)
 * opens the Done tab and scrolls to that job.
 */
type Tab = "active" | "completed" | "closed";
const TABS: Tab[] = ["active", "completed", "closed"];
const GROUPS: Record<Tab, JobStatus[]> = {
  active: ["pending", "accepted", "on_the_way", "arrived", "working"],
  completed: ["awaiting_confirmation", "disputed", "completed"],
  closed: ["cancelled"],
};

/** Furthest along first, new requests last. */
const ACTIVE_ORDER: JobStatus[] = ["working", "arrived", "on_the_way", "accepted", "pending"];
/** Done: the jobs waiting for you to confirm first. */
const DONE_ORDER: JobStatus[] = ["awaiting_confirmation", "disputed", "completed"];

export function CustomerJobs({ jobs, photos = {}, origin }: { jobs: Job[]; photos?: Record<string, { path: string; url: string }[]>; origin?: LatLng }) {
  const { t, locale } = useLocale();
  const params = useSearchParams();
  const paramTab = params.get("tab") as Tab | null;
  const focusJob = params.get("job");
  const [tab, setTab] = useState<Tab>(paramTab && TABS.includes(paramTab) ? paramTab : "active");
  const [cancelling, setCancelling] = useState<Job>();
  // Opens right after confirming, and from "Rate" on a completed job.
  const [rating, setRating] = useState<Job>();

  // Follow the alert's link (or the automatic switch) to the finished job.
  useEffect(() => {
    if (paramTab && TABS.includes(paramTab)) setTab(paramTab);
    if (!focusJob) return;
    const id = requestAnimationFrame(() => document.getElementById(`job-${focusJob}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
    return () => cancelAnimationFrame(id);
  }, [paramTab, focusJob]);

  let shown = jobs.filter((j) => GROUPS[tab].includes(j.status));
  if (tab === "active") shown = [...shown].sort((a, b) => ACTIVE_ORDER.indexOf(a.status) - ACTIVE_ORDER.indexOf(b.status));
  if (tab === "completed") shown = [...shown].sort((a, b) => DONE_ORDER.indexOf(a.status) - DONE_ORDER.indexOf(b.status));
  const waiting = jobs.filter((j) => j.status === "awaiting_confirmation").length;
  const count = (k: Tab) => jobs.filter((j) => GROUPS[k].includes(j.status)).length;

  return (
    <>
      <MobilePageHeader title={t("nav.jobs")} />
      <div className="mx-auto w-full max-w-3xl px-4 pt-4 sm:px-6 md:pt-8">
        <div className="mb-4 hidden items-center justify-between md:flex">
          <h1 className="text-xl font-semibold tracking-tight">{t("nav.jobs")}</h1>
        </div>
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: "active", label: t("bk.active"), count: count("active") },
            { value: "completed", label: t("bk.completed"), count: waiting || undefined },
            { value: "closed", label: t("bk.closed") },
          ]}
        />
        <div className="mt-4 flex flex-col gap-3">
          {shown.length === 0 && (
            <EmptyState title={t("bk.emptyTitle")} description={t("bk.emptyBody")} action={<Link href="/" className={buttonClasses({ size: "lg" })}>{t("bk.find")}</Link>} />
          )}
          {shown.map((job) => (
            <div key={job.id} id={`job-${job.id}`} className={job.id === focusJob ? "scroll-mt-20 rounded-xl ring-2 ring-brand ring-offset-2 ring-offset-bg" : "scroll-mt-20"}>
            <JobCard
              job={job}
              locale={locale}
              perspective="customer"
              highlight={job.status === "on_the_way" || job.status === "awaiting_confirmation"}
              details={
                <>
                  <CustomerJobSteps job={job} />
                  {origin && TRACKED_STATUSES.includes(job.status) && <LiveTracking job={job} origin={origin} />}
                  <WorkReport job={job as JobWithDetails} photos={photos[job.id]} />
                </>
              }
              actions={
                job.status === "awaiting_confirmation" ? (
                  <ConfirmJob job={job} onConfirmed={() => setRating(job)} />
                ) : job.status === "disputed" ? (
                  <p className="text-xs text-ink-muted"><span className="font-medium text-danger">{t("confirm.disputedLabel")}</span>{(job as JobWithDetails).disputeReason ? `: ${(job as JobWithDetails).disputeReason}` : ""}</p>
                ) : job.status === "cancelled" && (job as JobWithDetails).cancelledBy === "system" ? (
                  <p className="text-xs text-ink-muted">{t("cj.closedTaken")}</p>
                ) : job.status === "completed" ? (
                  <CompletedActions job={job as JobWithDetails} onRate={() => setRating(job)} />
                ) : job.status === "cancelled" ? undefined : (
                  <>
                    <Link href={`/messages?with=${job.technicianId}`} className={buttonClasses({ variant: "outline", size: "sm" })}><MessageCircle className="size-3.5" /> {t("action.chat")}</Link>
                    <Link href={`/technicians/${job.technicianId}`} className={buttonClasses({ variant: "outline", size: "sm" })}><Phone className="size-3.5" /> {t("action.call")}</Link>
                    {canCustomerCancel(job.status) && (
                      <button type="button" onClick={() => setCancelling(job)} className={buttonClasses({ variant: "ghost", size: "sm" }) + " text-danger"}>
                        <XCircle className="size-3.5" /> {t("cancel.confirm")}
                      </button>
                    )}
                  </>
                )
              }
            />
            </div>
          ))}
        </div>
      </div>
      {cancelling && <CancelRequestDialog job={cancelling} open onClose={() => setCancelling(undefined)} />}
      {rating && <RateJobDialog job={rating} open onClose={() => setRating(undefined)} />}
    </>
  );
}

/** A confirmed job: what the customer saved, and their rating (or a button to rate). */
function CompletedActions({ job, onRate }: { job: JobWithDetails; onRate: () => void }) {
  const { t } = useLocale();
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-2">
      {job.discount > 0 && (
        <p className="text-xs font-medium text-success">{t("discount.saved", { amount: formatUsd(job.discount), label: job.discountLabel ?? "" })}</p>
      )}
      {job.customerRating ? (
        <div className="min-w-0 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1.5">{t("rate.yours")} <Stars value={job.customerRating} /></span>
          {job.customerReview && <p className="mt-0.5 line-clamp-2 italic">“{job.customerReview}”</p>}
        </div>
      ) : (
        <button type="button" onClick={onRate} className={buttonClasses({ size: "sm" }) + " ml-auto"}>
          <Star className="size-3.5" /> {t("rate.button", { name: job.technicianName || t("cancel.theTechnician") })}
        </button>
      )}
    </div>
  );
}
