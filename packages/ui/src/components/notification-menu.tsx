"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { cn } from "../lib/cn";
import { playUiSound } from "../lib/sounds";
import { IconButton } from "./icon-button";

export type NotificationTone = "warning" | "success" | "danger" | "info" | "neutral";

export type NotificationItem = {
  /** Stable while the item is unchanged: a new id shows it as unread again. */
  id: string;
  title: string;
  detail?: string;
  /** ISO time; omit when there is no meaningful time. */
  at?: string;
  href: string;
  icon: ReactNode;
  tone?: NotificationTone;
};

export type NotificationMenuHandle = { toggle: () => void };

export type NotificationMenuLabels = {
  title: string;
  markAllRead: string;
  empty: string;
  loading: string;
  /** e.g. (n) => `Notifications (${n} new)` */
  button: (unread: number) => string;
  ago: (iso: string) => string;
};

const TONE: Record<NotificationTone, string> = {
  warning: "bg-warning-soft text-warning",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
  neutral: "bg-sunken text-ink",
};

export function timeAgoEn(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

function readSeen(key: string): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(key) ?? "[]") as string[]); } catch { return new Set(); }
}
function saveSeen(key: string, ids: Set<string>) {
  try { localStorage.setItem(key, JSON.stringify([...ids].slice(-300))); } catch { /* blocked storage: items just show as unread again */ }
}

/**
 * Topbar bell with a dropdown. The app supplies the items (`null` while
 * loading); which ones were read is remembered per device under `storageKey`.
 * Chimes when an item appears that wasn't there before (not on first load).
 */
export const NotificationMenu = forwardRef<NotificationMenuHandle, {
  items: NotificationItem[] | null;
  storageKey: string;
  labels: NotificationMenuLabels;
  /** Called each time the menu opens, e.g. to refresh. */
  onOpen?: () => void;
  className?: string;
}>(function NotificationMenu({ items, storageKey, labels, onOpen, className }, ref) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  const wrap = useRef<HTMLDivElement>(null);
  const known = useRef<Set<string> | null>(null);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  useImperativeHandle(ref, () => ({ toggle: () => setOpen((o) => !o) }), []);
  useEffect(() => setSeen(readSeen(storageKey)), [storageKey]);

  useEffect(() => {
    if (!items) return;
    if (known.current && items.some((n) => !known.current!.has(n.id))) playUiSound("message-received");
    known.current = new Set(items.map((n) => n.id));
  }, [items]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    onOpenRef.current?.();
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const unread = (items ?? []).filter((n) => !seen.has(n.id));
  const markSeen = (ids: string[]) => {
    const next = new Set(seen);
    ids.forEach((id) => next.add(id));
    setSeen(next);
    saveSeen(storageKey, next);
  };

  return (
    <div ref={wrap} className={cn("relative", className)}>
      <IconButton label={labels.button(unread.length)} icon={<Bell />} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)} />
      {unread.length > 0 && (
        <span className="pointer-events-none absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white">
          {unread.length > 9 ? "9+" : unread.length}
        </span>
      )}
      {open && (
        <div role="dialog" aria-label={labels.title} className="absolute right-0 top-full z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-surface shadow-float">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <p className="text-sm font-semibold">{labels.title}</p>
            {unread.length > 0 && (
              <button type="button" onClick={() => markSeen(unread.map((n) => n.id))} className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline">
                <CheckCheck className="size-3.5" /> {labels.markAllRead}
              </button>
            )}
          </div>
          <ul className="max-h-[60vh] touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain">
            {items === null && <li className="px-4 py-6 text-center text-sm text-ink-muted">{labels.loading}</li>}
            {items?.length === 0 && <li className="px-4 py-8 text-center text-sm text-ink-muted">{labels.empty}</li>}
            {items?.map((n) => {
              const isNew = !seen.has(n.id);
              return (
                <li key={n.id}>
                  <Link
                    href={n.href}
                    onClick={() => { markSeen([n.id]); setOpen(false); }}
                    className={cn("flex gap-3 border-b border-line px-4 py-3 last:border-b-0 hover:bg-sunken", isNew && "bg-mint-soft/60")}
                  >
                    <span className={cn("grid size-8 shrink-0 place-items-center rounded-full [&>svg]:size-4", TONE[n.tone ?? "neutral"])}>{n.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className={cn("text-[13px]", isNew ? "font-semibold" : "font-medium")}>{n.title}</span>
                        {isNew && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-danger" />}
                      </span>
                      {n.detail && <span className="line-clamp-2 text-xs text-ink-muted">{n.detail}</span>}
                      {n.at && <span className="text-2xs text-ink-subtle">{labels.ago(n.at)}</span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
});
