"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, TicketPercent, X } from "lucide-react";
import { CUSTOMER_DISPUTE_REASONS, formatUsd, type Job } from "@fixnear/core";
import { Button, Input, Modal, QuickReasonDialog, Skeleton, useToast } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { confirmJobCompletion, disputeJobCompletion, quoteJobDiscount, type CouponError, type DiscountQuote } from "@/lib/actions";

/**
 * Shown on a job the technician marked done: one big "Confirm" button with
 * the price, and "Report a problem" if the price or the work isn't right.
 */
export function ConfirmJob({ job, onConfirmed }: { job: Job; onConfirmed?: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { t } = useLocale();
  const [confirming, setConfirming] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = job.technicianName || t("cancel.theTechnician");
  const price = job.amount !== null ? formatUsd(job.amount) : "—";

  // Checkout: the best promotion applies by itself; a coupon code replaces it if it saves more.
  const [quote, setQuote] = useState<DiscountQuote | null>(null);
  const [code, setCode] = useState("");
  const [applying, setApplying] = useState(false);
  const [codeError, setCodeError] = useState<string>();

  const couponMessage = (e: CouponError, q?: DiscountQuote) =>
    e === "min_amount" ? t("discount.err.min_amount", { amount: formatUsd(q?.couponMinAmount ?? 0) })
      : e === "max_amount" ? t("discount.err.max_amount", { amount: formatUsd(q?.couponMaxAmount ?? 0) })
        : t(`discount.err.${e}`);

  async function loadQuote(withCode?: string) {
    const r = await quoteJobDiscount(job.id, withCode);
    if (!r.ok) {
      // No discount tables yet, or a server problem: confirming at full price still works.
      setQuote(null);
      if (withCode) setCodeError(r.error);
      return;
    }
    setQuote(r.data);
    setCodeError(r.data.couponError ? couponMessage(r.data.couponError, r.data) : undefined);
  }

  useEffect(() => {
    if (!confirming) return;
    setCode("");
    setCodeError(undefined);
    void loadQuote();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the dialog opens
  }, [confirming]);

  async function applyCode() {
    if (!code.trim()) return;
    setApplying(true);
    await loadQuote(code);
    setApplying(false);
  }

  async function removeCode() {
    setCode("");
    setCodeError(undefined);
    await loadQuote();
  }

  const couponApplied = quote?.applied === "coupon" ? quote.coupon : null;
  const total = quote ? formatUsd(quote.total) : price;

  async function confirm() {
    setBusy(true);
    const result = await confirmJobCompletion(job.id, couponApplied?.code);
    setBusy(false);
    if (!result.ok) {
      const reason = result.error.match(/coupon:(\w+)/)?.[1] as CouponError | undefined;
      if (reason) {
        // The code stopped working since the preview: show why and the new total, let them confirm again.
        // Quoting again with the code gives the exact reason (with amounts) and the new total.
        await loadQuote(couponApplied?.code);
        return;
      }
      toast({ tone: "error", title: t("confirm.failed"), description: result.error });
      return;
    }
    setConfirming(false);
    onConfirmed?.();
    toast({ tone: "success", title: t("confirm.done", { code: job.code }), description: t("confirm.doneBody", { amount: formatUsd(result.data.total), name }) });
    router.refresh();
  }

  return (
    <>
      <div className="flex w-full flex-col gap-2">
        <Button size="lg" fullWidth leftIcon={<Check className="size-5" />} onClick={() => setConfirming(true)}>
          {t("confirm.button", { amount: price })}
        </Button>
        <Button size="sm" variant="ghost" leftIcon={<AlertTriangle className="size-3.5" />} className="self-center text-danger" onClick={() => setDisputing(true)}>
          {t("confirm.problem")}
        </Button>
      </div>

      <Modal
        open={confirming}
        onClose={() => { if (!busy) setConfirming(false); }}
        size="sm"
        title={t("confirm.title")}
        description={`${job.code} · ${job.title}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={busy}>{t("confirm.notYet")}</Button>
            <Button loading={busy} disabled={applying} leftIcon={<Check className="size-4" />} onClick={confirm}>{t("confirm.yes")}</Button>
          </>
        }
      >
        {quote && quote.discount > 0 && (
          <dl className="mb-3 flex flex-col gap-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-ink-muted">{t("discount.price")}</dt><dd className="tabular">{formatUsd(quote.amount)}</dd></div>
            <div className="flex justify-between gap-3 text-success">
              <dt className="min-w-0 truncate">
                {quote.applied === "coupon" ? t("discount.coupon", { code: quote.coupon!.code }) : t("discount.promotion", { title: quote.promotion!.title })}
              </dt>
              <dd className="tabular">−{formatUsd(quote.discount)}</dd>
            </div>
          </dl>
        )}
        <div className="rounded-xl bg-bg p-4 text-center">
          <p className="text-xs text-ink-subtle">{quote && quote.discount > 0 ? t("discount.total", { name }) : t("confirm.youPay", { name })}</p>
          {quote === null && confirming && job.amount !== null ? <Skeleton className="mx-auto mt-2 h-7 w-20" /> : <p className="mt-1 text-2xl font-semibold tabular">{total}</p>}
          {quote && quote.discount > 0 && <p className="mt-1 text-xs text-ink-muted">{t("discount.covered", { name })}</p>}
        </div>

        <div className="mt-3">
          {couponApplied ? (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-success-soft px-3 py-2 text-sm text-success">
              <span className="inline-flex items-center gap-1.5"><TicketPercent className="size-4" /> {t("discount.applied", { code: couponApplied.code, amount: formatUsd(couponApplied.discount) })}</span>
              <Button size="sm" variant="ghost" leftIcon={<X className="size-3.5" />} onClick={removeCode} disabled={busy}>{t("discount.remove")}</Button>
            </div>
          ) : (
            <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void applyCode(); }}>
              <Input
                wrapperClassName="flex-1"
                label={t("discount.codeLabel")}
                value={code}
                onChange={(e) => { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "")); setCodeError(undefined); }}
                placeholder={t("discount.codePlaceholder")}
                maxLength={32}
                autoCapitalize="characters"
                autoComplete="off"
                className="font-mono tracking-wide"
                leftIcon={<TicketPercent />}
              />
              <Button type="submit" variant="outline" loading={applying} disabled={!code.trim() || busy}>{t("discount.apply")}</Button>
            </form>
          )}
          {codeError && <p role="alert" className="mt-1.5 text-xs text-danger">{codeError}</p>}
        </div>
        <p className="mt-3 text-xs text-ink-muted">{t("confirm.note")}</p>
      </Modal>

      <QuickReasonDialog
        open={disputing}
        onClose={() => setDisputing(false)}
        title={t("confirm.problemTitle")}
        description={`${job.code} · ${job.title}`}
        reasons={CUSTOMER_DISPUTE_REASONS}
        confirmLabel={t("confirm.problemSend")}
        keepLabel={t("confirm.notYet")}
        onConfirm={async (reason) => {
          const result = await disputeJobCompletion(job.id, reason);
          if (!result.ok) return result.error;
          toast({ tone: "info", title: t("confirm.problemSent"), description: t("confirm.problemSentBody") });
          router.refresh();
        }}
      />
    </>
  );
}
