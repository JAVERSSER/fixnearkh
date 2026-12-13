"use client";

import type { JobStatus } from "@fixnear/core";
import { JobProgress } from "@fixnear/ui";
import { useLocale, type TranslationKey } from "@fixnear/ui/i18n";

/** The technician's path through a job, in order. */
const STEPS = ["accepted", "on_the_way", "arrived", "working", "awaiting_confirmation"] as const satisfies readonly JobStatus[];

/**
 * A simple progress bar on each of "My jobs": the technician sees at a glance
 * where the job is and that the big button moves it one step forward.
 */
export function JobSteps({ status }: { status: JobStatus }) {
  const { t } = useLocale();
  const current = STEPS.indexOf(status as (typeof STEPS)[number]);
  if (current < 0) return null;
  return (
    <JobProgress
      status={status}
      steps={STEPS.map((s) => ({ status: s, label: t(`tj.step.${s}` as TranslationKey) }))}
      caption={t("tj.stepOf", { n: current + 1, total: STEPS.length })}
    />
  );
}
