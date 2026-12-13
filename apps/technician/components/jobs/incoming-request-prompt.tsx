"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { formatCreatedAt, getCategory } from "@fixnear/core";
import { Button, CategoryIcon, Modal } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { useJobs } from "./jobs-provider";
import { useAcceptJob } from "./job-actions";
import { RequestDetails } from "./request-details";

/** Requests the technician closed with X; they never pop up again on this device. */
const DISMISSED_KEY = "fixnear.dismissedRequests";

function loadDismissed(): ReadonlySet<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]");
    return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

/**
 * Pops up on any page when a request is waiting, so the technician can accept
 * it in one tap. Only the X closes it (not Escape or a tap outside); a closed
 * request is remembered and never pops up again, but stays on the Jobs board.
 * After accepting or closing, the next waiting request (if any) shows.
 */
export function IncomingRequestPrompt() {
  const { jobs } = useJobs();
  const { t, locale } = useLocale();
  const acceptJob = useAcceptJob();
  const [dismissed, setDismissed] = useState(loadDismissed);

  const waiting = jobs.filter((j) => j.status === "pending" && !dismissed.has(j.id));
  const job = waiting[0];
  if (!job) return null;

  const cat = getCategory(job.category);
  const dismiss = () => {
    // Keep only ids that are still waiting, so the list doesn't grow forever.
    const pending = new Set(jobs.filter((j) => j.status === "pending").map((j) => j.id));
    const next = new Set([...dismissed].filter((id) => pending.has(id))).add(job.id);
    setDismissed(next);
    try { localStorage.setItem(DISMISSED_KEY, JSON.stringify([...next])); } catch { /* storage full or blocked: still hidden this session */ }
  };

  return (
    <Modal
      open
      onClose={dismiss}
      closeOn="button"
      size="sm"
      title={waiting.length > 1 ? t("tj.newRequestMany", { n: waiting.length }) : t("tj.newRequest")}
      description={`${job.customerName} · ${formatCreatedAt(job.createdAt, locale)}`}
      footer={
        <Button size="lg" fullWidth leftIcon={<Check className="size-5" />} onClick={() => acceptJob(job)}>
          {t("tj.accept")}
        </Button>
      }
    >
      <div className="-mx-5 -mt-4">
        <div className="flex items-center gap-3 px-4 pb-1 pt-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-mint-soft text-brand">
            <CategoryIcon slug={job.category} className="size-[18px]" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">{job.title}</p>
            <p className="text-xs text-ink-muted">{locale === "km" ? cat.km : cat.en} · {job.code}</p>
          </div>
        </div>
        <RequestDetails job={job} />
      </div>
    </Modal>
  );
}
