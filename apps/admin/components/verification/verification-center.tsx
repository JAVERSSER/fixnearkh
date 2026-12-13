"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Circle, FileText, ImageIcon, MapPin, Phone, ShieldOff, XCircle } from "lucide-react";
import { REVIEW_ACTIONS, VERIFICATION_META, formatCreatedAt, getCategory, type VerificationApplication, type VerificationStatus } from "@fixnear/core";
import { Avatar, Button, CategoryIcon, ConfirmDialog, EmptyState, FilterBar, IconButton, StatusBadge, cn, useToast } from "@fixnear/ui";
import { DocumentViewer } from "./document-viewer";
import { CategoryFilter, countCategories } from "../category-filter";

type Requirement = { id: string; name: string; rule: "required" | "conditional"; categories: "all" | readonly string[]; note?: string };
type Action = "approve" | "reject" | "request_info" | "suspend" | "reactivate";

const ACTION_RESULT: Record<Action, VerificationStatus> = { approve: "approved", reject: "rejected", request_info: "more_info_required", suspend: "suspended", reactivate: "approved" };
const categoryLabel = (c: string) => getCategory(c as VerificationApplication["categories"][number])?.en ?? c;

const QUEUE_FILTERS: { label: string; statuses: VerificationStatus[] | null }[] = [
  { label: "Open", statuses: ["submitted", "under_review", "more_info_required"] },
  { label: "Approved", statuses: ["approved"] },
  { label: "Rejected", statuses: ["rejected", "suspended"] },
  { label: "All", statuses: null },
];

/**
 * Preview-only state. Each decision becomes a server action that re-checks
 * `verification.review`, validates the status transition and writes
 * verification_submissions + admin_activity_logs in one transaction.
 */
export function VerificationCenter({ initial, requirements, reviewer }: { initial: VerificationApplication[]; requirements: Requirement[]; reviewer: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [apps, setApps] = useState(initial);
  const [selectedId, setSelectedId] = useState<string | null>(params.get("id"));
  const [filter, setFilter] = useState(0);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [docId, setDocId] = useState<string | null>(null);
  const [pending, setPending] = useState<Action | null>(null);

  const statuses = QUEUE_FILTERS[filter]!.statuses;
  const byStatus = useMemo(() => apps.filter((a) => !statuses || statuses.includes(a.status)), [apps, statuses]);
  // Counts follow the status buttons, so "Open" + "Plumbing" = plumbing applications still to review.
  const categoryCounts = useMemo(() => countCategories(byStatus, (a) => a.categories, categoryLabel), [byStatus]);
  const queue = useMemo(
    () => byStatus.filter((a) => (!category || a.categories.includes(category as (typeof a.categories)[number])) && a.technicianName.toLowerCase().includes(search.trim().toLowerCase())),
    [byStatus, category, search],
  );
  const app = apps.find((a) => a.id === selectedId) ?? null;
  const doc = app?.documents.find((d) => d.id === docId) ?? app?.documents[0] ?? null;

  // Opening a submitted application claims it for review.
  useEffect(() => {
    if (app?.status === "submitted") setApps((all) => all.map((a) => (a.id === app.id ? { ...a, status: "under_review" } : a)));
    setDocId(null);
  }, [app?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const select = (id: string | null) => {
    setSelectedId(id);
    router.replace(id ? `/verification?id=${id}` : "/verification", { scroll: false });
  };

  const decideDoc = (status: "accepted" | "rejected") => {
    if (!app || !doc) return;
    setApps((all) => all.map((a) => (a.id === app.id ? { ...a, documents: a.documents.map((d) => (d.id === doc.id ? { ...d, status } : d)) } : a)));
    const next = app.documents.find((d) => d.id !== doc.id && d.status === "pending");
    if (next) setDocId(next.id);
  };

  const applicable = (r: Requirement) => r.categories === "all" || app?.categories.some((c) => (r.categories as readonly string[]).includes(c));
  const reqs = requirements.filter(applicable);
  const docFor = (r: Requirement) => app?.documents.find((d) => d.requirement === r.name);
  const requiredMissing = reqs.filter((r) => r.rule === "required" || r.categories !== "all").some((r) => docFor(r)?.status !== "accepted");

  const runAction = (action: Action, reason?: string) => {
    if (!app) return;
    setApps((all) => all.map((a) => (a.id === app.id ? { ...a, status: ACTION_RESULT[action], notes: reason ?? a.notes } : a)));
    toast({ tone: action === "approve" || action === "reactivate" ? "success" : "info", title: `${app.technicianName}: ${VERIFICATION_META[ACTION_RESULT[action]].label}`, description: "Logged to audit trail (preview)." });
  };

  return (
    <div className="grid overflow-clip rounded-2xl border border-line bg-surface lg:h-[calc(100dvh-11.5rem)] lg:min-h-[560px] lg:overflow-hidden lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
      {/* Queue */}
      <section aria-label="Applications" className={cn("flex min-h-0 flex-col border-line lg:border-r", app && "hidden lg:flex")}>
        <div className="flex flex-col gap-3 border-b border-line p-4">
          <FilterBar search={search} onSearch={setSearch} placeholder="Search applicants…" className="[&_label]:w-full" />
          <div role="group" aria-label="Filter by status" className="grid grid-cols-4 gap-1 rounded-xl bg-sunken p-1">
            {QUEUE_FILTERS.map((f, i) => {
              const active = filter === i;
              const count = apps.filter((a) => !f.statuses || f.statuses.includes(a.status)).length;
              return (
                <button key={f.label} type="button" aria-pressed={active} onClick={() => setFilter(i)} className={cn("flex min-w-0 flex-col items-center rounded-lg px-1 py-1.5 transition-colors", active ? "bg-surface text-ink shadow-card" : "text-ink-muted hover:text-ink")}>
                  <span className="text-sm font-semibold tabular leading-tight">{count}</span>
                  <span className="w-full truncate text-center text-2xs font-medium">{f.label}</span>
                </button>
              );
            })}
          </div>
          <CategoryFilter counts={categoryCounts} total={byStatus.length} value={category} onChange={setCategory} labelOf={categoryLabel} />
        </div>
        <ul className="flex-1 divide-y divide-line overflow-y-auto">
          {queue.length === 0 && <EmptyState title="Queue is clear" description="No applications match this filter." />}
          {queue.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => select(a.id)} aria-current={a.id === selectedId} className={cn("flex w-full items-start gap-3 px-4 py-3 text-left transition-colors", a.id === selectedId ? "bg-mint-soft" : "hover:bg-bg")}>
                <Avatar name={a.technicianName} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-semibold">{a.technicianName}</span>
                    <span className="shrink-0 text-2xs tabular text-ink-subtle">{formatCreatedAt(a.submittedAt)}</span>
                  </div>
                  <p className="truncate text-xs text-ink-muted">{a.categories.map((c) => getCategory(c).en).join(", ")} · {a.district}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <StatusBadge tone={VERIFICATION_META[a.status].tone}>{VERIFICATION_META[a.status].label}</StatusBadge>
                    <span className="text-2xs text-ink-subtle">{a.documents.length} docs</span>
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* Review */}
      <section aria-label="Application review" className={cn("min-h-0 min-w-0 flex-col", app ? "flex" : "hidden lg:flex")}>
        {!app ? (
          <EmptyState className="my-auto" icon={<FileText />} title="Select an application" description="Documents open in a watermarked viewer through short-lived signed links." />
        ) : (
          <>
            <header className="flex items-start gap-2 border-b border-line p-3 sm:gap-3 sm:p-5">
              <IconButton className="-ml-2 lg:hidden" label="Back to queue" icon={<ArrowLeft />} onClick={() => select(null)} />
              <Avatar name={app.technicianName} size="md" className="sm:hidden" />
              <Avatar name={app.technicianName} size="lg" className="max-sm:hidden" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold sm:text-lg">{app.technicianName}</h2>
                  <StatusBadge tone={VERIFICATION_META[app.status].tone}>{VERIFICATION_META[app.status].label}</StatusBadge>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                  {app.phone && <span className="inline-flex items-center gap-1"><Phone className="size-3.5" />{app.phone}</span>}
                  <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{app.district}</span>
                  <span>Submitted {formatCreatedAt(app.submittedAt)}</span>
                </div>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto">
              <div className="grid gap-5 p-4 sm:p-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
                <div className="flex flex-col gap-5">
                  <dl className="grid grid-cols-2 gap-3 text-[13px]">
                    <div className="rounded-xl border border-line p-3"><dt className="text-2xs text-ink-subtle">Experience</dt><dd className="mt-0.5 font-semibold">{app.yearsExperience} years</dd></div>
                    <div className="rounded-xl border border-line p-3"><dt className="text-2xs text-ink-subtle">Documents</dt><dd className="mt-0.5 font-semibold tabular">{app.documents.filter((d) => d.status === "accepted").length}/{app.documents.length} accepted</dd></div>
                  </dl>
                  <div>
                    <h3 className="mb-2 text-xs font-medium text-ink-muted">Service categories</h3>
                    <ul className="flex flex-wrap gap-2">{app.categories.map((c) => <li key={c} className="inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3 py-1 text-xs font-medium text-brand-deep"><CategoryIcon slug={c} className="size-3.5 text-brand" />{getCategory(c).en}</li>)}</ul>
                  </div>
                  <div>
                    <h3 className="mb-2 text-xs font-medium text-ink-muted">Skills</h3>
                    <ul className="flex flex-wrap gap-2">{app.skills.map((s) => <li key={s} className="rounded-full border border-line px-3 py-1 text-xs">{s}</li>)}</ul>
                  </div>
                  <div>
                    <h3 className="mb-2 text-xs font-medium text-ink-muted">Requirements</h3>
                    <ul className="flex flex-col gap-1">
                      {reqs.map((r) => {
                        const d = docFor(r);
                        const Icon = d?.status === "accepted" ? CheckCircle2 : d?.status === "rejected" ? XCircle : Circle;
                        return (
                          <li key={r.id}>
                            <button type="button" disabled={!d} onClick={() => d && setDocId(d.id)} className={cn("flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left disabled:cursor-not-allowed disabled:opacity-60", d && d.id === doc?.id ? "bg-bg" : "enabled:hover:bg-bg")}>
                              <Icon className={cn("mt-0.5 size-4 shrink-0", d?.status === "accepted" ? "text-success" : d?.status === "rejected" ? "text-danger" : "text-ink-subtle")} />
                              <span className="min-w-0 flex-1">
                                <span className="block text-[13px] font-medium">{r.name}</span>
                                <span className="block text-2xs text-ink-subtle">{r.rule === "required" ? "Required" : `Conditional · ${r.note}`}{!d && " · not uploaded"}</span>
                              </span>
                              {d && (d.kind === "pdf" ? <FileText className="size-4 text-ink-subtle" /> : <ImageIcon className="size-4 text-ink-subtle" />)}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  {app.notes && <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">{app.notes}</p>}
                </div>
                {doc && <DocumentViewer doc={doc} reviewer={reviewer} onDecide={decideDoc} locked={!["submitted", "under_review", "more_info_required"].includes(app.status)} />}
              </div>
            </div>

            <footer className="sticky bottom-0 z-10 flex flex-col gap-2 border-t border-line bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:flex-wrap sm:items-center sm:px-5 lg:static">
              {REVIEW_ACTIONS[app.status].length === 0 && <span className="text-xs text-ink-muted">No actions available for {VERIFICATION_META[app.status].label.toLowerCase()} applications.</span>}
              <div className="flex gap-2 empty:hidden max-sm:[&>*]:flex-1">
              {REVIEW_ACTIONS[app.status].includes("suspend") && <Button variant="outline" leftIcon={<ShieldOff className="size-4" />} onClick={() => setPending("suspend")}>Suspend</Button>}
              {REVIEW_ACTIONS[app.status].includes("reject") && <Button variant="outline" onClick={() => setPending("reject")}>Reject</Button>}
              {REVIEW_ACTIONS[app.status].includes("request_info") && <Button variant="outline" onClick={() => setPending("request_info")}>Request documents</Button>}
              </div>
              <div className="flex flex-col gap-2 empty:hidden sm:ml-auto sm:flex-row sm:items-center sm:gap-3">
                {REVIEW_ACTIONS[app.status].includes("approve") && requiredMissing && <span className="text-center text-xs text-ink-subtle sm:text-left">Accept all required documents to approve</span>}
                {REVIEW_ACTIONS[app.status].includes("approve") && <Button className="max-sm:w-full" disabled={requiredMissing} onClick={() => setPending("approve")}>Approve technician</Button>}
                {REVIEW_ACTIONS[app.status].includes("reactivate") && <Button className="max-sm:w-full" onClick={() => setPending("reactivate")}>Reactivate</Button>}
              </div>
            </footer>
          </>
        )}
      </section>

      {pending && app && (
        <ConfirmDialog
          open
          onClose={() => setPending(null)}
          onConfirm={(reason) => runAction(pending, reason)}
          title={{ approve: `Approve ${app.technicianName}?`, reject: `Reject ${app.technicianName}?`, request_info: "Request more documents", suspend: `Suspend ${app.technicianName}?`, reactivate: `Reactivate ${app.technicianName}?` }[pending]}
          description={{ approve: "They can open for work and receive jobs immediately.", reject: "The applicant is notified with your reason.", request_info: "The applicant can upload new files and resubmit.", suspend: "They are hidden from discovery and cannot receive new jobs.", reactivate: "Restores their approved status." }[pending]}
          confirmLabel={{ approve: "Approve", reject: "Reject application", request_info: "Send request", suspend: "Suspend", reactivate: "Reactivate" }[pending]}
          tone={pending === "reject" || pending === "suspend" ? "danger" : "default"}
          reasonLabel={pending === "reject" || pending === "request_info" || pending === "suspend" ? "Reason (sent to applicant)" : undefined}
        />
      )}
    </div>
  );
}
