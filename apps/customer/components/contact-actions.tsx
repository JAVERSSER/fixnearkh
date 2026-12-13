"use client";

import { useState } from "react";
import Link from "next/link";
import { MessageCircle, Phone, PhoneCall, Video, Wrench, XCircle } from "lucide-react";
import type { Technician } from "@fixnear/core";
import { Button, Modal, buttonClasses, cn } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { useCallTechnician } from "@fixnear/comms";

type Props = {
  technician: Technician;
  onRequest?: () => void;
  size?: "md" | "lg";
  /** "row": three across (cards, sticky bars). "stacked": chat+call, then a full-width request. */
  layout?: "row" | "stacked";
  /** When set, a Cancel button sits next to Request (the customer has an open request). */
  onCancel?: () => void;
  /** Disable Request (the customer already has an open request with this technician). */
  requestDisabled?: boolean;
  className?: string;
};

/**
 * The three primary contact actions. Request is the visual primary;
 * Chat and Call are equal secondaries.
 */
export function ContactActions({ technician: t, onRequest, size = "md", layout = "row", onCancel, requestDisabled = false, className }: Props) {
  const { t: tr } = useLocale();
  const [callOpen, setCallOpen] = useState(false);
  const callTechnician = useCallTechnician();
  const startCall = (type: "voice" | "video") => {
    setCallOpen(false);
    void callTechnician(t, type);
  };
  const requestHref = `/technicians/${t.id}?request=1`;
  const requestLabel =
    layout === "row" ? (
      <>
        <span className="min-[400px]:hidden">{tr("action.requestShort")}</span>
        <span className="hidden min-[400px]:inline">{tr("action.request")}</span>
      </>
    ) : (
      tr("action.request")
    );

  return (
    <>
      <div className={cn("grid gap-2 [&>*]:min-w-0 [&>*]:px-2", layout === "row" && !onCancel ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)]" : "grid-cols-2 [&>*:last-child]:col-span-2", className)}>
        <Link href={`/messages?with=${t.id}`} className={buttonClasses({ variant: "outline", size })}>
          <MessageCircle className="size-4" aria-hidden /> {tr("action.chat")}
        </Link>
        <Button variant="outline" size={size} leftIcon={<Phone className="size-4" />} onClick={() => setCallOpen(true)}>
          {tr("action.call")}
        </Button>
        {(() => {
          const request = onRequest || requestDisabled ? (
            <Button
              size={size}
              leftIcon={<Wrench className="size-4" />}
              onClick={onRequest}
              disabled={requestDisabled}
              title={requestDisabled ? tr("contact.alreadyOpen") : undefined}
              className={onCancel ? "flex-1" : undefined}
            >
              {requestLabel}
            </Button>
          ) : (
            <Link href={requestHref} className={cn(buttonClasses({ size }), onCancel && "flex-1")}>
              <Wrench className="size-4" aria-hidden /> {requestLabel}
            </Link>
          );
          if (!onCancel) return request;
          return (
            <div className="flex gap-2 !px-0">
              {request}
              <Button variant="outline" size={size} leftIcon={<XCircle className="size-4" />} onClick={onCancel} className="flex-1 border-danger/40 text-danger">
                {tr("action.cancel")}
              </Button>
            </div>
          );
        })()}
      </div>

      <Modal open={callOpen} onClose={() => setCallOpen(false)} title={tr("contact.callTitle", { name: t.name })} description={tr("contact.callBody")} size="sm">
        <div className="flex flex-col gap-2">
          <CallOption icon={<PhoneCall className="size-5" />} title={tr("contact.voice")} body={tr("contact.voiceBody")} onClick={() => startCall("voice")} />
          <CallOption icon={<Video className="size-5" />} title={tr("contact.video")} body={tr("contact.videoBody")} onClick={() => startCall("video")} />
        </div>
      </Modal>
    </>
  );
}

function CallOption({ icon, title, body, onClick }: { icon: React.ReactNode; title: string; body: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-start gap-3 rounded-xl border border-line p-3 text-left transition-colors enabled:hover:border-brand enabled:hover:bg-mint-soft">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-mint-soft text-brand">{icon}</span>
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-sm font-semibold text-ink">
          {title}
        </span>
        <span className="mt-0.5 block text-xs text-ink-muted">{body}</span>
      </span>
    </button>
  );
}
