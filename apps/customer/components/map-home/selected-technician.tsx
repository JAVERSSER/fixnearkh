"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { X } from "lucide-react";
import { canCustomerCancel, formatDistance, formatUsd, getCategory, type Job, type Technician } from "@fixnear/core";
import { Avatar, Rating, VerifiedBadge, cn } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { ContactActions } from "../contact-actions";
import { CancelRequestDialog } from "../cancel-request-dialog";
import { ActiveRequestStatus } from "../profile/active-request-status";

type Props = { technician: Technician; distanceKm: number; activeJob: Job | null; onClose: () => void; className?: string };

/** Map-anchored preview: compact on phones, a side panel on desktop. */
export function SelectedTechnician({ technician: t, distanceKm, activeJob, onClose, className }: Props) {
  const { t: tr, locale } = useLocale();
  const cat = getCategory(t.categories[0]!);
  const [cancelOpen, setCancelOpen] = useState(false);
  const onCancel = activeJob && canCustomerCancel(activeJob.status) ? () => setCancelOpen(true) : undefined;
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ type: "spring", stiffness: 420, damping: 36 }}
      className={cn("rounded-2xl border border-line bg-surface p-4 shadow-float", className)}
    >
      <div className="flex items-start gap-3">
        <Avatar name={t.name} size="lg" status={t.workStatus} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Link href={`/technicians/${t.id}`} className="truncate text-[15px] font-semibold text-ink hover:underline">
              {locale === "km" && t.nameKm ? t.nameKm : t.name}
            </Link>
            {t.verified && <VerifiedBadge iconOnly />}
          </div>
          <p className="truncate text-xs text-ink-muted">{locale === "km" ? cat.km : cat.en} · {tr("tech.yearsExp", { n: t.yearsExperience })}</p>
          <div className="mt-1 flex items-center gap-3 text-xs">
            <Rating value={t.rating} count={t.reviewCount} />
            <span className="tabular text-ink-muted">{formatDistance(distanceKm)}</span>
            {t.liveAt && (
              <span className="inline-flex items-center gap-1 font-medium text-success" title={new Date(t.liveAt).toLocaleTimeString()}>
                <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-success" />{tr("map.live")}
              </span>
            )}
          </div>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="-mr-1 -mt-1 rounded-md p-1 text-ink-subtle hover:bg-sunken hover:text-ink"><X className="size-4" /></button>
      </div>

      <dl className="mt-3 grid grid-cols-3 divide-x divide-line rounded-xl bg-bg py-2 text-center">
        <div><dt className="text-2xs text-ink-subtle">{tr("profile.pricing")}</dt><dd className="text-sm font-semibold tabular">{t.startingPrice !== null ? formatUsd(t.startingPrice) : "—"}</dd></div>
        <div><dt className="text-2xs text-ink-subtle">{tr("tech.jobsDone")}</dt><dd className="text-sm font-semibold tabular">{t.completedJobs}</dd></div>
        <div><dt className="text-2xs text-ink-subtle">{tr("tech.replies")}</dt><dd className="text-sm font-semibold tabular">~{t.responseMinutes}m</dd></div>
      </dl>

      {activeJob && <ActiveRequestStatus job={activeJob} className="mt-3" />}
      <ContactActions technician={t} requestDisabled={!!activeJob} onCancel={onCancel} className="mt-3" />
      <Link href={`/technicians/${t.id}`} className="mt-2 block text-center text-xs font-medium text-brand hover:underline">{tr("action.viewProfile")}</Link>
      {activeJob && <CancelRequestDialog job={activeJob} open={cancelOpen} onClose={() => setCancelOpen(false)} />}
    </motion.div>
  );
}
