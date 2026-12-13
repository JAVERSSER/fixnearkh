"use client";

import { useState } from "react";
import Link from "next/link";
import { Banknote, Check, FileText, Hourglass, MessageCircle, Navigation, X } from "lucide-react";
import { TECHNICIAN_ACTION_LABEL, TECHNICIAN_DECLINE_REASONS, formatUsd, isPlaceholder, nextTechnicianStep, parseCoordinates } from "@fixnear/core";
import { Button, QuickReasonDialog, Stars, buttonClasses, useToast } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { useJobs, type BoardJob } from "./jobs-provider";
import { CompletionModal, QuoteModal } from "./job-dialogs";

function directionsUrl(job: BoardJob) {
  const pin = job.customerLocation ?? parseCoordinates(job.address);
  if (pin) return `https://www.google.com/maps/dir/?api=1&destination=${pin.lat},${pin.lng}`;
  const place = !isPlaceholder("address", job.address) ? job.address! : job.district;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${place}, Phnom Penh`)}`;
}

/** One-tap accept, shared by the job cards and the new-request pop-up. */
export function useAcceptJob() {
  const { transition } = useJobs();
  const toast = useToast();
  const { t } = useLocale();
  return (job: BoardJob) => {
    transition(job.id, "accepted");
    toast({ tone: "success", title: t("tj.acceptedToast", { code: job.code }), description: t("tj.acceptedToastBody", { name: job.customerName }) });
  };
}

/** Renders only the actions valid for the job's current status. */
export function JobActions({ job }: { job: BoardJob }) {
  const { transition, patch, complete } = useJobs();
  const toast = useToast();
  const { t, locale } = useLocale();
  const [rejecting, setRejecting] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const acceptJob = useAcceptJob();
  const next = nextTechnicianStep(job.status);

  const contact = (
    <Link href={`/messages?job=${job.id}`} className={buttonClasses({ variant: "ghost", size: "sm" })}>
      <MessageCircle className="size-3.5" /> {t("tj.contact")}
    </Link>
  );

  if (job.status === "pending") {
    return (
      <>
        <Button size="lg" fullWidth leftIcon={<Check className="size-5" />} onClick={() => acceptJob(job)}>{t("tj.accept")}</Button>
        <Button size="sm" variant="outline" leftIcon={<FileText className="size-3.5" />} onClick={() => setQuoting(true)}>{job.quote ? t("tj.quoted", { amount: formatUsd(job.quote) }) : t("tj.sendQuote")}</Button>
        <Button size="sm" variant="ghost" leftIcon={<X className="size-3.5" />} onClick={() => setRejecting(true)}>{t("tj.decline")}</Button>
        <span className="ml-auto">{contact}</span>
        <QuickReasonDialog
          open={rejecting}
          onClose={() => setRejecting(false)}
          title={t("tj.declineTitle", { code: job.code })}
          description={t("tj.declineBody")}
          reasons={TECHNICIAN_DECLINE_REASONS}
          confirmLabel={t("tj.declineConfirm")}
          keepLabel={t("tj.keep")}
          onConfirm={(reason) => { transition(job.id, "cancelled", { rejectReason: reason }); toast({ tone: "info", title: t("tj.declinedToast", { code: job.code }) }); }}
        />
        <QuoteModal open={quoting} onClose={() => setQuoting(false)} jobTitle={job.title} onSubmit={({ amount }) => { patch(job.id, { quote: amount }); setQuoting(false); toast({ title: t("tj.quoteSent", { amount: formatUsd(amount) }) }); }} />
      </>
    );
  }

  if (next) {
    const isCompletion = next === "awaiting_confirmation";
    const label = TECHNICIAN_ACTION_LABEL[next]!;
    const actionLabel = locale === "km" ? label.km : label.en;
    return (
      <>
        <Button size="lg" fullWidth onClick={() => (isCompletion ? setCompleting(true) : (transition(job.id, next), toast({ title: actionLabel })))}>
          {actionLabel}
        </Button>
        <a href={directionsUrl(job)} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: "outline", size: "sm" })}>
          <Navigation className="size-3.5" /> {t("tj.navigate")}
        </a>
        <span className="ml-auto">{contact}</span>
        <CompletionModal
          open={completing}
          onClose={() => setCompleting(false)}
          jobTitle={job.title}
          defaultAmount={job.quote}
          onSubmit={async ({ amount, summary, photos }) => {
            if (await complete(job.id, { amount, summary, photos })) { setCompleting(false); toast({ tone: "success", title: t("tj.completionSent"), description: t("tj.completionSentBody") }); }
          }}
        />
      </>
    );
  }

  if (job.status === "awaiting_confirmation" || job.status === "completed") {
    return (
      <>
        {job.status === "completed" && job.discount > 0 && job.amount != null && (
          <p className="w-full text-xs text-ink-muted">
            {t("tj.discountNote", { label: job.discountLabel ?? "", amount: formatUsd(job.amount - job.discount), discount: formatUsd(job.discount) })}
          </p>
        )}
        {job.status === "completed" && (
          <div className="w-full rounded-lg bg-bg px-3 py-2 text-xs">
            <p className="flex items-center gap-1.5 text-ink-muted">
              {t("rate.customerGave")}:{" "}
              {job.customerRating ? <Stars value={job.customerRating} /> : <span className="text-ink-subtle">{t("rate.notYet")}</span>}
            </p>
            {job.customerReview && <p className="mt-1 italic text-ink">“{job.customerReview}”</p>}
          </div>
        )}
        {job.cashReceived ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success"><Banknote className="size-4" /> {t("tj.cashReceived")}</span>
        ) : (
          <Button size="sm" variant="mint" leftIcon={<Banknote className="size-3.5" />} onClick={() => { patch(job.id, { cashReceived: true }); toast({ title: t("tj.cashToast"), description: t("tj.cashToastBody") }); }}>
            {t("tj.confirmCash")}
          </Button>
        )}
        {job.status === "awaiting_confirmation" && (
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted"><Hourglass className="size-3.5" /> {t("tj.waitingCustomer")}</span>
        )}
        <span className="ml-auto">{contact}</span>
      </>
    );
  }

  if (job.status === "disputed") {
    return (
      <>
        <p className="text-xs text-ink-muted"><span className="font-medium text-danger">{t("tj.customerProblem")}</span>{job.disputeReason ? `: ${job.disputeReason}` : ""}</p>
        <span className="ml-auto">{contact}</span>
      </>
    );
  }

  if (job.status === "cancelled" && job.cancelledBy === "customer") {
    return (
      <>
        <p className="text-xs text-ink-muted"><span className="font-medium text-danger">{t("tj.cancelledByCustomer")}</span>{job.rejectReason ? `: ${job.rejectReason}` : ""}</p>
        <span className="ml-auto">{contact}</span>
      </>
    );
  }
  if (job.status === "cancelled" && job.cancelledBy === "system") {
    return <p className="text-xs font-medium text-ink-muted">{t("tj.takenByOther")}</p>;
  }
  if (!job.rejectReason) return null;
  return <p className="text-xs text-ink-muted">{t("tj.declinedReason", { reason: job.rejectReason })}</p>;
}
