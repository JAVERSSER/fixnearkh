"use client";

import { useRouter } from "next/navigation";
import { CUSTOMER_CANCEL_REASONS, type Job } from "@fixnear/core";
import { QuickReasonDialog, useToast } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { cancelServiceRequest } from "@/lib/actions";

/** Pick a reason with one tap, then cancel. The job moves to "Cancelled" for both sides. */
export function CancelRequestDialog({ job, open, onClose }: { job: Job; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { t } = useLocale();
  const afterAccept = job.status !== "pending";

  return (
    <QuickReasonDialog
      open={open}
      onClose={onClose}
      title={t("cancel.title")}
      description={`${job.code} · ${job.title}`}
      reasons={CUSTOMER_CANCEL_REASONS}
      confirmLabel={t("cancel.confirm")}
      keepLabel={t("cancel.keep")}
      notice={
        afterAccept && (
          <p className="mb-3 rounded-lg bg-warning-soft px-3 py-2 text-sm text-ink">
            {t(job.status === "on_the_way" ? "cancel.warnOnTheWay" : "cancel.warnAccepted", { name: job.technicianName || t("cancel.theTechnician") })}
          </p>
        )
      }
      onConfirm={async (reason) => {
        const result = await cancelServiceRequest(job.id, reason);
        if (!result.ok) return result.error;
        toast({ tone: "success", title: t("cancel.done", { code: job.code }), description: t("cancel.doneBody") });
        router.refresh();
      }}
    />
  );
}
