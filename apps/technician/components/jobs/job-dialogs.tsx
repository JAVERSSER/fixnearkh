"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { formatUsd, splitCommission } from "@fixnear/core";
import { Button, FileUpload, Input, Modal, Textarea } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";

/** Platform rate shown for preview; the server reads the active commission_rules row. */
export const PREVIEW_COMMISSION_RATE = 10;

type T = ReturnType<typeof useLocale>["t"];
const money = (t: T) => z.coerce.number<number>({ message: t("dlg.enterAmount") }).positive(t("dlg.positive")).max(5000, t("dlg.checkAmount")).multipleOf(0.01, t("dlg.twoDecimals"));

const quoteSchema = (t: T) => z.object({ amount: money(t), note: z.string().max(300).optional() });
type QuoteInput = z.infer<ReturnType<typeof quoteSchema>>;

export function QuoteModal({ open, onClose, onSubmit, jobTitle }: { open: boolean; onClose: () => void; onSubmit: (v: QuoteInput) => void; jobTitle: string }) {
  const { t } = useLocale();
  const schema = useMemo(() => quoteSchema(t), [t]);
  const { register, handleSubmit, reset, formState: { errors, isValid, isSubmitting } } = useForm<QuoteInput>({ resolver: zodResolver(schema), mode: "onChange" });
  useEffect(() => { if (open) reset(); }, [open, reset]);
  const close = () => { if (!isSubmitting) onClose(); };
  return (
    <Modal
      open={open}
      onClose={close}
      title={t("dlg.quoteTitle")}
      description={jobTitle}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={isSubmitting}>{t("action.cancel")}</Button>
          <Button type="submit" form="quote-form" disabled={!isValid} loading={isSubmitting}>{t("tj.sendQuote")}</Button>
        </>
      }
    >
      <form id="quote-form" noValidate onSubmit={handleSubmit((v) => { onSubmit(v); reset(); })} className="flex flex-col gap-4">
        <Input label={t("dlg.estimate")} type="number" inputMode="decimal" step="0.01" placeholder="20" required error={errors.amount?.message} {...register("amount")} />
        <Textarea label={t("dlg.note")} rows={3} placeholder={t("dlg.notePlaceholder")} error={errors.note?.message} {...register("note")} />
      </form>
    </Modal>
  );
}

const completionSchema = (t: T) => z.object({ amount: money(t), summary: z.string().trim().max(500).optional() });
type CompletionInput = z.infer<ReturnType<typeof completionSchema>>;

export function CompletionModal({ open, onClose, onSubmit, jobTitle, defaultAmount }: { open: boolean; onClose: () => void; onSubmit: (v: CompletionInput & { photos: File[] }) => Promise<unknown> | void; jobTitle: string; defaultAmount?: number }) {
  const { t } = useLocale();
  const schema = useMemo(() => completionSchema(t), [t]);
  const [photos, setPhotos] = useState<File[]>([]);
  const { register, handleSubmit, watch, reset, formState: { errors, isValid, isSubmitting } } = useForm<CompletionInput>({ resolver: zodResolver(schema), defaultValues: { amount: defaultAmount }, mode: "onChange" });
  useEffect(() => { if (open) { reset({ amount: defaultAmount, summary: "" }); setPhotos([]); } }, [open, defaultAmount, reset]);
  const close = () => { if (!isSubmitting) onClose(); };
  const raw = Number(watch("amount"));
  const split = Number.isFinite(raw) && raw > 0 ? splitCommission(raw, PREVIEW_COMMISSION_RATE) : null;

  return (
    <Modal
      open={open}
      onClose={close}
      title={t("dlg.doneTitle")}
      description={jobTitle}
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={isSubmitting}>{t("action.cancel")}</Button>
          <Button type="submit" form="complete-form" disabled={!isValid} loading={isSubmitting}>{t("dlg.doneSubmit")}</Button>
        </>
      }
    >
      <form id="complete-form" noValidate onSubmit={handleSubmit(async (v) => { await onSubmit({ ...v, photos }); })} className="flex flex-col gap-4">
        <Input label={t("dlg.finalPrice")} type="number" inputMode="decimal" step="0.01" required autoFocus error={errors.amount?.message} {...register("amount")} />
        {split && (
          <dl className="grid grid-cols-3 gap-2 rounded-xl bg-bg p-3 text-center text-xs">
            <div><dt className="text-ink-subtle">{t("dlg.customerPays")}</dt><dd className="mt-0.5 text-sm font-semibold tabular">{formatUsd(split.serviceValue)}</dd></div>
            <div><dt className="text-ink-subtle">FixNear ({PREVIEW_COMMISSION_RATE}%)</dt><dd className="mt-0.5 text-sm font-semibold tabular text-warning">−{formatUsd(split.platformShare)}</dd></div>
            <div><dt className="text-ink-subtle">{t("dlg.youKeep")}</dt><dd className="mt-0.5 text-sm font-semibold tabular text-brand">{formatUsd(split.technicianShare)}</dd></div>
          </dl>
        )}
        <Textarea label={`${t("dlg.summary")} ${t("req.optional")}`} rows={2} placeholder={t("dlg.summaryPlaceholder")} error={errors.summary?.message} {...register("summary")} />
        <FileUpload label={`${t("dlg.photos")} ${t("req.optional")}`} hint={isSubmitting && photos.length ? t("dlg.uploadingPhotos") : undefined} accept={["image/*"]} maxFiles={6} maxSizeMB={10} value={photos} onChange={setPhotos} />
        <p className="text-xs text-ink-muted">{t("dlg.doneNote")}</p>
      </form>
    </Modal>
  );
}
