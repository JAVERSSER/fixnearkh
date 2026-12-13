"use client";

import { useEffect, useRef, useState } from "react";
import { BriefcaseBusiness } from "lucide-react";
import type { JobStatus } from "@fixnear/core";
import { EmptyState, JobCard, Tabs, cn } from "@fixnear/ui";
import { useLocale, type TranslationKey } from "@fixnear/ui/i18n";
import { JobActions } from "./job-actions";
import { CompletionReport } from "./completion-report";
import { JobSteps } from "./job-steps";
import { RequestDetails } from "./request-details";
import { JobLiveLocation, LIVE_LOCATION_STATUSES } from "./job-live-location";
import { inTab, useJobs, type BoardJob, type BoardTab } from "./jobs-provider";

const TABS: BoardTab[] = ["incoming", "mine", "done", "history"];
const LABEL = (g: BoardTab) => `tj.tab.${g}` as TranslationKey;
const EMPTY = (g: BoardTab) => `tj.empty.${g}` as TranslationKey;

/** "My jobs": the job closest to finishing first, so the next thing to do is on top. */
const STEP_ORDER: JobStatus[] = ["working", "arrived", "on_the_way", "accepted"];

type HistoryFilter = "all" | "done" | "cancelled";
const HISTORY_FILTERS: HistoryFilter[] = ["all", "done", "cancelled"];

const HIGHLIGHT_MS = 4000;

export function JobsBoard({ initialTab = "incoming", initialHistory = "all" }: { initialTab?: BoardTab; initialHistory?: HistoryFilter }) {
  const { jobs, lastMoved } = useJobs();
  const { t, locale } = useLocale();
  const [tab, setTab] = useState<BoardTab>(initialTab);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>(initialHistory);
  const [flashId, setFlashId] = useState<string | null>(null);
  const cardRefs = useRef(new Map<string, HTMLDivElement>());

  // Accepting a job moves it to "My jobs", finishing it moves it to "Done": follow it there.
  useEffect(() => {
    if (!lastMoved) return;
    setTab(lastMoved.tab);
    setFlashId(lastMoved.id);
    const scroll = requestAnimationFrame(() => cardRefs.current.get(lastMoved.id)?.scrollIntoView({ behavior: "smooth", block: "center" }));
    const clear = setTimeout(() => setFlashId(null), HIGHLIGHT_MS);
    return () => { cancelAnimationFrame(scroll); clearTimeout(clear); };
  }, [lastMoved]);

  let shown = jobs.filter((j) => inTab(j, tab));
  if (tab === "mine") shown = [...shown].sort((a, b) => STEP_ORDER.indexOf(a.status) - STEP_ORDER.indexOf(b.status));
  if (tab === "history" && historyFilter !== "all") {
    shown = shown.filter((j) => (historyFilter === "done" ? j.status === "completed" : j.status !== "completed"));
  }

  const card = (job: BoardJob) => (
    <div
      key={job.id}
      ref={(el) => { if (el) cardRefs.current.set(job.id, el); else cardRefs.current.delete(job.id); }}
      className={cn("min-w-0 rounded-xl transition-shadow duration-500", flashId === job.id && "ring-2 ring-brand ring-offset-2")}
    >
      <JobCard
        job={job}
        locale={locale}
        perspective="technician"
        highlight={job.status === "pending"}
        className={cn(tab === "history" && "opacity-90")}
        details={
          <>
            {tab === "mine" && <JobSteps status={job.status} />}
            {tab !== "history" && <RequestDetails job={job} />}
            {tab !== "history" && LIVE_LOCATION_STATUSES.includes(job.status) && <JobLiveLocation job={job} />}
            <CompletionReport job={job} />
          </>
        }
        actions={<JobActions job={job} />}
      />
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight sm:text-xl">{t("nav.techJobs")}</h1>
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        items={TABS.map((g) => ({ value: g, label: t(LABEL(g)), count: g === "history" ? undefined : jobs.filter((j) => inTab(j, g)).length }))}
      />
      {tab === "history" && (
        <div className="mt-3 flex flex-wrap gap-2">
          {HISTORY_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={historyFilter === f}
              onClick={() => setHistoryFilter(f)}
              className={cn("h-8 rounded-full border px-3 text-xs font-medium", historyFilter === f ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-muted hover:text-ink")}
            >
              {t(`tj.filter.${f}` as TranslationKey)}
            </button>
          ))}
        </div>
      )}
      <div className="mt-4 grid items-start gap-3 xl:grid-cols-2">
        {shown.length === 0 && <EmptyState className="xl:col-span-2" icon={<BriefcaseBusiness />} title={t("tj.emptyTitle")} description={t(EMPTY(tab))} />}
        {shown.map(card)}
      </div>
    </div>
  );
}
