"use client";

import type { Job, JobStatus } from "@fixnear/core";
import { JobProgress } from "@fixnear/ui";
import { useLocale, type TranslationKey } from "@fixnear/ui/i18n";

/** The customer's view of a job, in order. "completed" ticks every step. */
const STEPS = ["pending", "accepted", "on_the_way", "arrived", "working", "awaiting_confirmation"] as const satisfies readonly JobStatus[];
const SHOWN: readonly JobStatus[] = [...STEPS, "completed"];

/**
 * Where the job is, at a glance: numbered steps plus one plain sentence
 * saying what's happening now and whether the customer needs to do anything.
 */
export function CustomerJobSteps({ job }: { job: Job }) {
  const { t } = useLocale();
  if (!SHOWN.includes(job.status)) return null;
  const name = job.technicianName || t("cancel.theTechnician");
  const current = STEPS.indexOf(job.status as (typeof STEPS)[number]);
  return (
    <JobProgress
      status={job.status}
      steps={STEPS.map((s) => ({ status: s, label: t(`cs.step.${s}` as TranslationKey) }))}
      doneStatuses={["completed"]}
      caption={current >= 0 ? t("tj.stepOf", { n: current + 1, total: STEPS.length }) : t("cs.allDone")}
      message={t(`cs.now.${job.status}` as TranslationKey, { name })}
    />
  );
}
