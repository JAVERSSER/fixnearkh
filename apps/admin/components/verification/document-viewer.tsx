"use client";

import { useEffect, useState } from "react";
import { Check, FileText, ImageIcon, Lock, X } from "lucide-react";
import type { VerificationDocument } from "@fixnear/core";
import { Button, StatusBadge, cn } from "@fixnear/ui";

/**
 * Preview pane for a private document. In production the file is fetched via
 * a server route that checks `verification.review`, writes an audit-log row and
 * returns a 60-second signed URL from the private `technician-documents` bucket.
 * The overlay watermark discourages screenshots leaving the review tool.
 */
/** `locked`: the application is no longer under review, so document decisions are read-only. */
export function DocumentViewer({ doc, reviewer, onDecide, locked = false }: { doc: VerificationDocument; reviewer: string; onDecide: (status: "accepted" | "rejected") => void; locked?: boolean }) {
  const [expiresIn, setExpiresIn] = useState(60);
  useEffect(() => {
    setExpiresIn(60);
    const id = setInterval(() => setExpiresIn((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [doc.id]);

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        {doc.kind === "pdf" ? <FileText className="size-4 text-ink-subtle" /> : <ImageIcon className="size-4 text-ink-subtle" />}
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{doc.requirement}</span>
        <span className="inline-flex items-center gap-1 text-2xs tabular text-ink-subtle"><Lock className="size-3" /> Signed link · {expiresIn}s</span>
      </div>
      <div className="relative flex aspect-[16/10] items-center justify-center overflow-hidden bg-sunken">
        <div className={cn("flex w-3/5 flex-col gap-2 rounded-lg bg-surface p-4 shadow-card", doc.kind === "pdf" ? "aspect-[3/4] w-2/5" : "aspect-[1.6]")}>
          <div className="h-2 w-1/3 rounded bg-line" />
          <div className="flex flex-1 gap-3">
            {doc.kind === "image" && <div className="aspect-[3/4] h-full rounded bg-line-strong/60" />}
            <div className="flex flex-1 flex-col gap-1.5">{Array.from({ length: 5 }, (_, i) => <div key={i} className="h-1.5 rounded bg-line" style={{ width: `${90 - i * 12}%` }} />)}</div>
          </div>
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-0 flex rotate-[-18deg] scale-125 flex-wrap content-center items-center justify-center gap-x-10 gap-y-8 opacity-[0.09]">
          {Array.from({ length: 12 }, (_, i) => <span key={i} className="whitespace-nowrap text-sm font-semibold text-brand-deep">CONFIDENTIAL · {reviewer}</span>)}
        </div>
        <span className="absolute bottom-2 left-2 rounded-md bg-surface/90 px-2 py-1 text-2xs text-ink-muted">Preview placeholder — no real document</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
        <span className="text-xs text-ink-muted">{doc.fileName}{doc.expiresAt && ` · expires ${doc.expiresAt}`}</span>
        <div className="ml-auto flex items-center gap-2">
          {doc.status !== "pending" && <StatusBadge tone={doc.status === "accepted" ? "success" : "danger"}>{doc.status === "accepted" ? "Accepted" : "Rejected"}</StatusBadge>}
          <Button size="sm" variant="outline" leftIcon={<X className="size-3.5" />} disabled={locked || doc.status === "rejected"} title={locked ? "Application is closed for review" : undefined} onClick={() => onDecide("rejected")}>Reject</Button>
          <Button size="sm" variant="mint" leftIcon={<Check className="size-3.5" />} disabled={locked || doc.status === "accepted"} title={locked ? "Application is closed for review" : undefined} onClick={() => onDecide("accepted")}>Accept</Button>
        </div>
      </div>
    </div>
  );
}
