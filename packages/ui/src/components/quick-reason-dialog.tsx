"use client";

import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "../lib/cn";
import { useLocale } from "../i18n/locale-provider";
import { Button } from "./button";
import { Textarea } from "./field";
import { Modal } from "./overlay";

type Reason = { readonly en: string; readonly km: string };

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** Shown above the reasons (e.g. a warning). */
  notice?: ReactNode;
  reasons: readonly Reason[];
  confirmLabel: string;
  /** Label of the button that closes without doing anything. */
  keepLabel: string;
  /** Resolve with an error message to keep the dialog open and show it. */
  onConfirm: (reason: string) => Promise<string | void> | string | void;
};

const OTHER = "__other";

/**
 * Pick a reason with one tap (big buttons, no typing). "Other" asks for a
 * short note. The reason is sent in the language the user is using.
 */
export function QuickReasonDialog({ open, onClose, title, description, notice, reasons, confirmLabel, keepLabel, onConfirm }: Props) {
  const { t, locale } = useLocale();
  const [choice, setChoice] = useState<string>();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const label = (r: Reason) => (locale === "km" ? r.km : r.en);
  const reason = choice === OTHER ? note.trim() : [choice, note.trim()].filter(Boolean).join(" — ");
  const valid = choice !== undefined && (choice !== OTHER || note.trim().length >= 3);

  function reset() {
    setChoice(undefined);
    setNote("");
    setError(undefined);
  }
  function close() {
    if (busy) return;
    reset();
    onClose();
  }
  async function confirm() {
    setBusy(true);
    setError(undefined);
    try {
      const failed = await onConfirm(reason);
      if (failed) { setError(failed); return; }
      reset();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  const options = [...reasons.map((r) => ({ value: label(r), text: label(r) })), { value: OTHER, text: t("reason.other") }];

  return (
    <Modal
      open={open}
      onClose={close}
      size="sm"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={busy}>{keepLabel}</Button>
          <Button variant="danger" onClick={confirm} loading={busy} disabled={!valid}>{confirmLabel}</Button>
        </>
      }
    >
      {notice}
      <fieldset disabled={busy}>
        <legend className="mb-2 text-sm font-medium">{t("reason.pick")}</legend>
        <div className="flex flex-col gap-2">
          {options.map((o) => {
            const selected = choice === o.value;
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={selected}
                onClick={() => setChoice(o.value)}
                className={cn(
                  "flex min-h-12 items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left text-sm transition-colors",
                  selected ? "border-brand bg-mint-soft font-medium text-brand-deep" : "border-line bg-surface hover:border-brand",
                )}
              >
                {o.text}
                {selected && <Check className="size-4 shrink-0 text-brand" aria-hidden />}
              </button>
            );
          })}
        </div>
        {choice !== undefined && (
          <Textarea
            wrapperClassName="mt-3"
            label={choice === OTHER ? t("reason.tellUs") : t("reason.addMore")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            rows={2}
            required={choice === OTHER}
            autoFocus={choice === OTHER}
          />
        )}
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
    </Modal>
  );
}
