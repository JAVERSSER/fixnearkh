"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { RATING_COMMENT_MAX, type Job } from "@fixnear/core";
import { Button, Modal, StarInput, Textarea, useToast } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { rateJob } from "@/lib/actions";

/**
 * "How was {technician}?": 1–5 stars and an optional comment. Opens by itself
 * right after the customer confirms a job, and from the "Rate" button on any
 * completed job they haven't rated yet.
 */
export function RateJobDialog({ job, open, onClose }: { job: Job; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { t } = useLocale();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const name = job.technicianName || t("cancel.theTechnician");

  useEffect(() => {
    if (!open) return;
    setStars(0);
    setComment("");
    setError(undefined);
  }, [open]);

  async function send() {
    if (!stars) { setError(t("rate.pick")); return; }
    setBusy(true);
    const result = await rateJob(job.id, stars, comment);
    setBusy(false);
    if (!result.ok) {
      toast({ tone: "error", title: t("rate.failed"), description: result.error });
      return;
    }
    onClose();
    toast({ tone: "success", title: t("rate.thanks"), description: t("rate.thanksBody", { name }) });
    router.refresh();
  }

  return (
    <Modal
      open={open}
      onClose={() => { if (!busy) onClose(); }}
      size="sm"
      title={t("rate.title", { name })}
      description={`${job.code} · ${job.title}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>{t("rate.later")}</Button>
          <Button loading={busy} leftIcon={<Send className="size-4" />} onClick={send}>{t("rate.send")}</Button>
        </>
      }
    >
      <p className="text-sm text-ink-muted">{t("rate.body")}</p>
      <StarInput
        className="mt-4"
        value={stars}
        onChange={(n) => { setStars(n); setError(undefined); }}
        disabled={busy}
        aria-label={t("rate.stars")}
        labels={[t("rate.l1"), t("rate.l2"), t("rate.l3"), t("rate.l4"), t("rate.l5")]}
      />
      {error && <p role="alert" className="text-center text-xs text-danger">{error}</p>}
      <Textarea
        wrapperClassName="mt-3"
        label={t("rate.comment")}
        placeholder={t("rate.commentPlaceholder")}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={RATING_COMMENT_MAX}
        rows={3}
        disabled={busy}
      />
    </Modal>
  );
}
