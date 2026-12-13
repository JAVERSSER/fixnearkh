"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Mail, MapPin, Phone, XCircle } from "lucide-react";
import { formatCreatedAt, getCategory, type CategorySlug } from "@fixnear/core";
import { Button, Card, Chip, ConfirmDialog, EmptyState, StatusBadge, useToast } from "@fixnear/ui";
import { CategoryFilter, countCategories } from "./category-filter";
import type { JoinRequest } from "@/lib/application-actions";
import { approveJoinRequest, rejectJoinRequest } from "@/lib/application-actions";

const FILTERS = [
  { label: "Waiting", status: "pending" },
  { label: "Approved", status: "approved" },
  { label: "Rejected", status: "rejected" },
  { label: "All", status: null },
] as const;

const BADGE = {
  pending: { label: "Waiting for approval", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
} as const;

export function JoinRequests({ requests }: { requests: JoinRequest[] }) {
  const toast = useToast();
  const router = useRouter();
  const [filter, setFilter] = useState(0);
  const [category, setCategory] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "approve" | "reject"; req: JoinRequest } | null>(null);
  const [, startTransition] = useTransition();
  const status = FILTERS[filter]!.status;
  const byStatus = status ? requests.filter((r) => r.status === status) : requests;
  // Counts follow the status chip, so "Waiting" + "Plumbing" = plumbers waiting for approval.
  const categoryLabel = (c: string) => getCategory(c as CategorySlug)?.en ?? c;
  const categories = countCategories(byStatus, (r) => r.categories, categoryLabel);
  const shown = category ? byStatus.filter((r) => r.categories.includes(category)) : byStatus;

  async function decide(reason?: string) {
    if (!confirm) return;
    const { kind, req } = confirm;
    const r = kind === "approve" ? await approveJoinRequest(req.id) : await rejectJoinRequest(req.id, reason ?? "");
    if (!r.ok) { toast({ tone: "error", title: `Couldn't ${kind} ${req.fullName}`, description: r.error }); return; }
    toast({ tone: kind === "approve" ? "success" : "info", title: `${req.fullName}: ${kind === "approve" ? "approved" : "rejected"}`, description: r.message });
    setConfirm(null);
    startTransition(() => router.refresh());
  }

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="scrollbar-none flex min-w-0 gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain sm:flex-1">
          {FILTERS.map((f, i) => (
            <Chip key={f.label} active={filter === i} onClick={() => setFilter(i)} count={f.status ? requests.filter((r) => r.status === f.status).length : requests.length}>{f.label}</Chip>
          ))}
        </div>
        <CategoryFilter counts={categories} total={byStatus.length} value={category} onChange={setCategory} labelOf={categoryLabel} />
      </div>
      {shown.length === 0 ? (
        <Card><EmptyState title="Nothing here" description={status === "pending" ? "No technicians are waiting for approval." : "No requests match this filter."} /></Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {shown.map((r) => (
            <Card key={r.id} className="flex flex-col gap-3 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold">{r.fullName}</h2>
                  {r.nameKm && <p className="font-khmer text-sm text-ink-muted">{r.nameKm}</p>}
                </div>
                <StatusBadge tone={BADGE[r.status].tone}>{BADGE[r.status].label}</StatusBadge>
              </div>
              <ul className="grid gap-1.5 text-sm text-ink-muted [&_svg]:size-3.5 [&_svg]:shrink-0">
                <li className="flex items-center gap-2"><Phone /><a href={`tel:${r.phone.replace(/[^+0-9]/g, "")}`} className="font-medium text-brand hover:underline">{r.phone}</a></li>
                <li className="flex items-center gap-2"><Mail /><span className="truncate">{r.email}</span></li>
                <li className="flex items-center gap-2"><MapPin />{r.district}{r.lat != null && r.lng != null ? <a className="text-brand hover:underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${r.lat},${r.lng}`}>· map</a> : " · no location"}</li>
              </ul>
              <div className="flex flex-wrap gap-1.5">
                {r.categories.map((c) => <span key={c} className="rounded-full bg-sunken px-2 py-0.5 text-xs">{getCategory(c as CategorySlug)?.en ?? c}</span>)}
                <span className="rounded-full bg-sunken px-2 py-0.5 text-xs">{r.yearsExperience} yr{r.yearsExperience === 1 ? "" : "s"} experience</span>
              </div>
              {r.bio && <p className="whitespace-pre-line text-sm">{r.bio}</p>}
              {r.status === "rejected" && r.rejectReason && <p className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">Reason sent: {r.rejectReason}</p>}
              <p className="text-2xs text-ink-subtle">
                Applied {formatCreatedAt(r.createdAt)}{r.updatedAt !== r.createdAt && ` · updated ${formatCreatedAt(r.updatedAt)}`}{r.reviewedAt && ` · reviewed ${formatCreatedAt(r.reviewedAt)}`}
              </p>
              {r.status === "pending" && (
                <div className="mt-auto flex gap-2 border-t border-line pt-3">
                  <Button className="flex-1" leftIcon={<CheckCircle2 className="size-4" />} onClick={() => setConfirm({ kind: "approve", req: r })}>Approve</Button>
                  <Button className="flex-1" variant="outline" leftIcon={<XCircle className="size-4" />} onClick={() => setConfirm({ kind: "reject", req: r })}>Reject</Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={confirm?.kind === "approve"}
        onClose={() => setConfirm(null)}
        onConfirm={() => decide()}
        title={`Approve ${confirm?.req.fullName ?? ""}?`}
        description="This creates their technician profile and lets them use the technician app. They appear to customers once they go online, and need a $5/month subscription to accept jobs."
        confirmLabel="Approve"
      />
      <ConfirmDialog
        open={confirm?.kind === "reject"}
        onClose={() => setConfirm(null)}
        onConfirm={(reason) => decide(reason)}
        title={`Reject ${confirm?.req.fullName ?? ""}?`}
        description="They'll see your reason in the technician app and can fix their details and apply again."
        confirmLabel="Reject"
        tone="danger"
        reasonLabel="Reason shown to the applicant"
      />
    </>
  );
}
