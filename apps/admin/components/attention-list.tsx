"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AlarmClock, CheckCircle2, ChevronRight, EyeOff, PartyPopper, RotateCcw } from "lucide-react";
import { Button, Card, CardHeader, EmptyState, Modal, StatusBadge, Textarea, useToast } from "@fixnear/ui";
import type { AttentionItem, AttentionKind, AttentionPriority, HiddenAttentionItem } from "@/lib/attention";
import { markAttentionHandled, restoreAttention, snoozeAttention } from "@/lib/attention-actions";

const PRIORITY: Record<AttentionPriority, { label: string; tone: "danger" | "warning" | "info" }> = {
  urgent: { label: "Urgent", tone: "danger" },
  high: { label: "High", tone: "warning" },
  medium: { label: "Medium", tone: "info" },
};

const SNOOZE_OPTIONS = [
  { hours: 1, label: "1 hour" },
  { hours: 4, label: "4 hours" },
  { hours: 24, label: "1 day" },
  { hours: 72, label: "3 days" },
];

export type AttentionSection = { kind: AttentionKind; title: string; description: string };

/** "3h 20m", "2d 4h". */
function duration(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60_000));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

type Dialog = { mode: "snooze" | "handled"; item: AttentionItem } | null;

export function AttentionList({ sections, items, hidden, actionsReady, now }: {
  sections: AttentionSection[]; items: AttentionItem[]; hidden: HiddenAttentionItem[]; actionsReady: boolean; now: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const open = (mode: "snooze" | "handled", item: AttentionItem) => { setNote(""); setDialog({ mode, item }); };

  async function run(key: string, title: string, fn: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) {
    setBusy(key);
    const r = await fn();
    setBusy(null);
    if (!r.ok) { toast({ tone: "error", title: `Couldn't save: ${title}`, description: r.error }); return; }
    setDialog(null);
    toast({ tone: "success", title, description: r.message });
    startTransition(() => router.refresh());
  }

  const input = (i: AttentionItem) => ({ itemId: i.id, label: i.title, fingerprint: i.fingerprint, note });

  return (
    <>
      {!actionsReady && (
        <p className="mb-5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          Run supabase/migrations/0024_attention_actions.sql in Supabase to turn on Snooze and Mark handled.
        </p>
      )}

      {items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<PartyPopper />}
            title="All clear"
            description={hidden.length ? `Nothing needs you right now. ${hidden.length} snoozed or handled item${hidden.length === 1 ? " is" : "s are"} hidden below.` : "Nothing needs you right now. New problems show up here and as a count in the sidebar."}
          />
        </Card>
      ) : (
        <div className="grid gap-5">
          {sections.map((s) => {
            const rows = items.filter((i) => i.kind === s.kind);
            if (!rows.length) return null;
            return (
              <Card key={s.kind} className="min-w-0">
                <CardHeader title={`${s.title} (${rows.length})`} description={s.description} />
                <ul className="divide-y divide-line">
                  {rows.map((i) => (
                    <li key={i.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-5">
                      <Link href={i.href} className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1 hover:bg-bg">
                        <StatusBadge tone={PRIORITY[i.priority].tone}>{PRIORITY[i.priority].label}</StatusBadge>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium">{i.title}</p>
                          <p className="truncate text-2xs text-ink-subtle">{i.detail}</p>
                        </div>
                        <span className="whitespace-nowrap text-xs tabular text-ink-muted" title={new Date(i.since).toLocaleString()}>{duration(now - Date.parse(i.since))}</span>
                        <ChevronRight className="size-4 shrink-0 text-ink-subtle" />
                      </Link>
                      {actionsReady && (
                        <div className="flex shrink-0 gap-2">
                          <Button size="sm" variant="outline" leftIcon={<AlarmClock className="size-4" />} onClick={() => open("snooze", i)}>Snooze</Button>
                          <Button size="sm" variant="outline" leftIcon={<CheckCircle2 className="size-4" />} onClick={() => open("handled", i)}>Handled</Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      {hidden.length > 0 && (
        <details className="group mt-5 rounded-xl border border-line bg-surface">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium sm:px-5">
            <EyeOff className="size-4 text-ink-subtle" /> Snoozed and handled ({hidden.length})
            <ChevronRight className="ml-auto size-4 text-ink-subtle transition-transform group-open:rotate-90" />
          </summary>
          <ul className="divide-y divide-line border-t border-line">
            {hidden.map((i) => (
              <li key={i.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{i.title}</p>
                  <p className="truncate text-2xs text-ink-subtle">
                    {i.hidden.action === "snoozed" ? `Snoozed · back in ${duration(Date.parse(i.hidden.until ?? "") - now)}` : "Handled · comes back if the situation changes"}
                    {i.hidden.by ? ` · by ${i.hidden.by}` : ""}
                    {i.hidden.note ? ` — “${i.hidden.note}”` : ""}
                  </p>
                </div>
                <Button
                  size="sm" variant="ghost" leftIcon={<RotateCcw className="size-4" />} loading={busy === `restore:${i.id}`}
                  onClick={() => run(`restore:${i.id}`, "Brought back", () => restoreAttention(input(i)))}
                >
                  Bring back
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <Modal
        open={dialog !== null}
        onClose={() => setDialog(null)}
        title={dialog?.mode === "snooze" ? "Snooze this item" : "Mark as handled"}
        description={dialog?.item.title}
        size="sm"
        footer={dialog?.mode === "handled" ? (
          <>
            <Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
            <Button loading={busy === "handled"} onClick={() => run("handled", "Marked handled", () => markAttentionHandled(input(dialog.item)))}>Mark handled</Button>
          </>
        ) : (
          <Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
        )}
      >
        <div className="grid gap-4">
          <Textarea
            label="Note (optional)"
            placeholder={dialog?.mode === "snooze" ? "e.g. Called the customer, they'll reply tonight" : "e.g. Refunded the customer, technician warned"}
            maxLength={500}
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {dialog?.mode === "snooze" ? (
            <div className="grid grid-cols-2 gap-2">
              {SNOOZE_OPTIONS.map((o) => (
                <Button key={o.hours} variant="outline" loading={busy === `snooze:${o.hours}`} disabled={busy !== null}
                  onClick={() => run(`snooze:${o.hours}`, `Snoozed for ${o.label}`, () => snoozeAttention(input(dialog.item), o.hours))}>
                  {o.label}
                </Button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-ink-subtle">It stays hidden while nothing changes. If the job moves on and goes wrong again, it comes back on the list.</p>
          )}
        </div>
      </Modal>
    </>
  );
}
