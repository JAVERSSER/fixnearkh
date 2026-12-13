"use client";

import { useState } from "react";
import { Button } from "./button";
import { Modal } from "./overlay";
import { Textarea } from "./field";

type Props = {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason?: string) => void | Promise<void>;
  title: string;
  description?: string;
  confirmLabel?: string;
  tone?: "default" | "danger";
  /** Ask for a reason (e.g. rejection). Confirm stays disabled until filled. */
  reasonLabel?: string;
};

export function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmLabel = "Confirm", tone = "default", reasonLabel }: Props) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => { if (busy) return; setReason(""); onClose(); };
  const reasonMissing = !!reasonLabel && reason.trim().length < 5;
  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={busy}>Cancel</Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            loading={busy}
            disabled={reasonMissing}
            title={reasonMissing ? "Enter a reason (at least 5 characters)" : undefined}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm(reasonLabel ? reason.trim() : undefined);
                setReason("");
                onClose();
              } finally { setBusy(false); }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {reasonLabel ? (
        <Textarea label={reasonLabel} required disabled={busy} value={reason} onChange={(e) => setReason(e.target.value)} hint="Shared with the applicant. Minimum 5 characters." rows={3} />
      ) : (
        <p className="text-sm text-ink-muted">This action is recorded in the audit log.</p>
      )}
    </Modal>
  );
}
