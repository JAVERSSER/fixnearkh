import type { ReactNode } from "react";
import { Check } from "lucide-react";
import type { JobStatus } from "@fixnear/core";
import { cn } from "../lib/cn";

export type JobProgressStep = { status: JobStatus; label: string };

type Props = {
  status: JobStatus;
  /** The path through the job, in order. A status after the last step shows every step done. */
  steps: JobProgressStep[];
  /** Small line above the steps, e.g. "Step 2 of 5". */
  caption?: ReactNode;
  /** Line under the steps saying what happens now. */
  message?: ReactNode;
  /** Statuses that count as "past every step" (e.g. completed). */
  doneStatuses?: JobStatus[];
};

/**
 * Numbered steps with a line between them: done steps are ticked, the
 * current one is ringed. Used on job cards in the technician and customer apps.
 */
export function JobProgress({ status, steps, caption, message, doneStatuses = [] }: Props) {
  const found = steps.findIndex((s) => s.status === status);
  const current = found >= 0 ? found : doneStatuses.includes(status) ? steps.length : -1;
  if (current < 0) return null;

  return (
    <div className="border-t border-line px-4 py-3">
      {caption && <p className="mb-2 text-2xs font-medium text-ink-subtle">{caption}</p>}
      <ol className="flex items-start">
        {steps.map((step, i) => {
          const done = i < current;
          const now = i === current;
          return (
            <li key={step.status} className="relative flex min-w-0 flex-1 flex-col items-center gap-1 px-0.5 text-center">
              {i > 0 && <span aria-hidden className={cn("absolute right-1/2 top-3 h-0.5 w-full -translate-y-1/2", i <= current ? "bg-brand" : "bg-line")} />}
              <span
                aria-current={now ? "step" : undefined}
                className={cn(
                  "relative z-10 flex size-6 items-center justify-center rounded-full text-2xs font-semibold tabular",
                  done && "bg-brand text-white",
                  now && "bg-brand text-white ring-4 ring-brand/20",
                  !done && !now && "border border-line bg-surface text-ink-subtle",
                )}
              >
                {done ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span className={cn("w-full break-words text-[10px] leading-tight sm:text-2xs", now ? "font-semibold text-ink" : "text-ink-subtle")}>{step.label}</span>
            </li>
          );
        })}
      </ol>
      {message && <p className="mt-3 rounded-lg bg-bg px-3 py-2 text-[13px] text-ink">{message}</p>}
    </div>
  );
}
