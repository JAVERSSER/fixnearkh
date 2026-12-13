"use client";

import { useMemo, useState, type ReactNode } from "react";
import { createColumnHelper } from "@tanstack/react-table";
import { JOB_STATUS_META, formatCreatedAt, formatUsd, getCategory, type JobStatus, type JobWithDetails } from "@fixnear/core";
import { ClipboardCheck } from "lucide-react";
import { CategoryIcon, Chip, DataTable, FilterBar, StatusBadge } from "@fixnear/ui";
import { JobDetailsModal } from "./job-details-modal";
import { CategoryFilter, countCategories } from "./category-filter";
import { useUrlSearch } from "@/lib/use-url-search";
import { agoShort, useTechnicianLive, type TechnicianLive, type TechnicianLiveRow } from "@/lib/use-technician-live";

/** Jobs where the technician's whereabouts matter: accepted until they finish. */
const UNDER_WAY: JobStatus[] = ["accepted", "on_the_way", "arrived", "working"];
const WORK = { online: ["Online", "success"], busy: ["Busy", "warning"], away: ["Away", "neutral"], offline: ["Offline", "neutral"] } as const;

/** Technician name plus, for jobs under way, their work status and live GPS. */
function TechnicianCell({ job, live, align = "start" }: { job: Job; live?: TechnicianLive; align?: "start" | "end" }) {
  const show = live && UNDER_WAY.includes(job.status);
  return (
    <div className={align === "end" ? "flex flex-col items-end gap-0.5" : "flex flex-col items-start gap-0.5"}>
      <span>{job.technicianName}</span>
      {show && (
        <span className="flex flex-wrap items-center gap-1">
          <StatusBadge tone={WORK[live.workStatus][1]} dot={false}>{WORK[live.workStatus][0]}</StatusBadge>
          {live.liveAt ? (
            <span className="inline-flex items-center gap-1 text-2xs font-medium text-success" title={`Live GPS, last fix ${new Date(live.liveAt).toLocaleTimeString()}`}>
              <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-success" />Live · {agoShort(live.liveAt)}
            </span>
          ) : (
            <span className="text-2xs text-ink-subtle">No live GPS</span>
          )}
        </span>
      )}
    </div>
  );
}

type Job = JobWithDetails;

/** "by customer" / "declined by technician" for cancelled jobs; nothing otherwise. */
function cancelNote(j: Job) {
  if (j.status !== "cancelled") return null;
  return j.cancelledBy === "customer" ? "by customer" : j.cancelledBy === "technician" ? "declined by technician" : j.cancelledBy === "system" ? "another technician accepted" : null;
}

/** Status badge, plus who cancelled and why for cancelled jobs. */
function JobStatusCell({ job, align = "start", withNote = true }: { job: Job; align?: "start" | "end"; withNote?: boolean }) {
  const meta = JOB_STATUS_META[job.status];
  const note = withNote ? cancelNote(job) : null;
  return (
    <div className={align === "end" ? "flex flex-col items-end" : "flex flex-col items-start"}>
      <StatusBadge tone={meta.tone}>{meta.en}</StatusBadge>
      {note && (
        <span className="mt-0.5 block max-w-[200px] truncate text-2xs text-ink-subtle" title={job.rejectReason ? `${note}: ${job.rejectReason}` : note}>
          {note}{job.rejectReason ? ` · ${job.rejectReason}` : ""}
        </span>
      )}
    </div>
  );
}

const col = createColumnHelper<Job>();
/** Columns; with `live`, the Technician column shows status and live GPS for jobs under way. */
const makeColumns = (live: Record<string, TechnicianLive> | null, categoryHeader: ReactNode = null) => [
  col.accessor("code", { header: "Job", cell: (c) => <span className="font-medium tabular">{c.getValue()}</span> }),
  col.accessor("title", {
    header: "Problem",
    cell: (c) => (
      <span className="flex max-w-[260px] items-center gap-1.5">
        <span className="truncate">{c.getValue()}</span>
        {c.row.original.completionSummary && <ClipboardCheck className="size-3.5 shrink-0 text-brand" aria-label="Has a work report" />}
      </span>
    ),
  }),
  col.accessor("category", { header: "Category", meta: { headerExtra: categoryHeader }, cell: (c) => <span className="inline-flex items-center gap-1.5 text-ink-muted"><CategoryIcon slug={c.getValue()} className="size-3.5" />{getCategory(c.getValue()).en}</span> }),
  col.accessor("customerName", { header: "Customer" }),
  col.accessor("technicianName", { header: "Technician", cell: (c) => <TechnicianCell job={c.row.original} live={live?.[c.row.original.technicianId]} /> }),
  col.accessor("status", { header: "Status", cell: (c) => <JobStatusCell job={c.row.original} /> }),
  col.accessor("amount", { header: "Value", cell: (c) => (c.getValue() === null ? <span className="text-ink-subtle">—</span> : <span className="tabular">{formatUsd(c.getValue()!)}</span>), sortingFn: "basic" }),
  col.accessor("createdAt", { header: "Created", cell: (c) => <span className="text-ink-muted tabular">{formatCreatedAt(c.getValue())}</span> }),
];

const FILTERS: { label: string; statuses: JobStatus[] | null }[] = [
  { label: "All", statuses: null },
  { label: "Pending", statuses: ["pending"] },
  { label: "Active", statuses: ["accepted", "on_the_way", "arrived", "working", "awaiting_confirmation"] },
  { label: "Completed", statuses: ["completed"] },
  { label: "Cancelled", statuses: ["cancelled"] },
  { label: "Disputed", statuses: ["disputed"] },
];

const categoryLabel = (c: string) => getCategory(c as Job["category"])?.en ?? c;

/**
 * Pass `categoryFilter` to add a Category chip row with job counts.
 * Pass `technicianLive` (Jobs page) to show each technician's work status and
 * live GPS on jobs under way, updating in real time.
 */
export function RecentJobsTable({ jobs, pageSize = 6, technicianLive, categoryFilter = false }: { jobs: Job[]; pageSize?: number; technicianLive?: TechnicianLiveRow[]; categoryFilter?: boolean }) {
  const [search, setSearch] = useUrlSearch();
  const [filter, setFilter] = useState(0);
  const [category, setCategory] = useState<string | null>(null);
  const [open, setOpen] = useState<Job | null>(null);
  const withLive = !!technicianLive;
  const live = useTechnicianLive(technicianLive ?? [], withLive);
  const isTracked = (j: Job) => UNDER_WAY.includes(j.status) && !!live[j.technicianId]?.liveAt;
  const filters = useMemo(
    () => (withLive ? [...FILTERS.slice(0, 3), { label: "Live now", statuses: null, tracked: true }, ...FILTERS.slice(3)] : FILTERS) as (typeof FILTERS[number] & { tracked?: boolean })[],
    [withLive],
  );
  const current = filters[filter]!;
  const statuses = current.statuses;
  const byStatus = current.tracked ? jobs.filter(isTracked) : statuses ? jobs.filter((j) => statuses.includes(j.status)) : jobs;
  // Counts follow the status chip, so "Pending" + "Plumbing" = pending plumbing jobs.
  const categoryCounts = categoryFilter ? countCategories(byStatus, (j) => [j.category], categoryLabel) : [];
  const data = category ? byStatus.filter((j) => j.category === category) : byStatus;
  const trackedCount = withLive ? jobs.filter(isTracked).length : 0;
  // The Category filter sits in the Category column header; phones have no headers, so it shows in the filter bar there.
  const categoryControl = (compact: boolean) => (
    <CategoryFilter compact={compact} counts={categoryCounts} total={byStatus.length} value={category} onChange={setCategory} labelOf={categoryLabel} />
  );
  const countsKey = categoryCounts.map(([c, n]) => `${c}:${n}`).join("|");
  const columns = useMemo(
    () => makeColumns(withLive ? live : null, categoryFilter ? categoryControl(true) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [withLive, live, categoryFilter, category, countsKey, byStatus.length],
  );
  return (
    <>
      <div className="border-b border-line px-4 py-3 sm:px-5">
        <FilterBar
          search={search}
          onSearch={setSearch}
          placeholder="Search jobs…"
          actions={categoryFilter && <div className="md:hidden">{categoryControl(false)}</div>}
        >
          {filters.map((f, i) => <Chip key={f.label} active={filter === i} count={f.tracked ? trackedCount : undefined} onClick={() => setFilter(i)}>{f.label}</Chip>)}
        </FilterBar>
      </div>
      <DataTable
        columns={columns}
        data={data}
        globalFilter={search}
        pageSize={pageSize}
        emptyTitle="No jobs match"
        onRowClick={setOpen}
        renderMobileRow={(j) => (
          <div>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-2xs font-medium tabular text-ink-subtle">{j.code} · {formatCreatedAt(j.createdAt)}</p>
              <p className="truncate text-[13px] font-medium">{j.title}</p>
              <p className="text-xs text-ink-muted">{j.customerName} →</p>
              <div className="text-xs text-ink-muted"><TechnicianCell job={j} live={withLive ? live[j.technicianId] : undefined} /></div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <JobStatusCell job={j} align="end" withNote={false} />
              {j.amount !== null && <span className="text-xs font-semibold tabular">{formatUsd(j.amount)}</span>}
            </div>
          </div>
          {cancelNote(j) && <p className="mt-1 truncate text-2xs text-ink-subtle">Cancelled {cancelNote(j)}{j.rejectReason ? ` · ${j.rejectReason}` : ""}</p>}
          </div>
        )}
      />
      <JobDetailsModal job={open} onClose={() => setOpen(null)} />
    </>
  );
}
