"use client";

import { useCallback, useEffect, useState } from "react";
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video, X } from "lucide-react";
import { Avatar, EmptyState, ErrorState, IconButton, Skeleton, cn, formatDuration } from "@fixnear/ui";
import { useLocale, type TranslationKey } from "@fixnear/ui/i18n";
import { useComms } from "../provider";
import { listCalls, markCallsSeen } from "../services/calls";
import type { CallRow } from "../types";

function describe(call: CallRow, outgoing: boolean): TranslationKey {
  switch (call.status) {
    case "ended": return "call.ended";
    case "rejected": return "call.rejected";
    case "failed": return "call.failed";
    case "missed": return outgoing ? "call.noAnswer" : "call.missed";
    // The caller gave up: for the receiver that's a missed call.
    case "cancelled": return outgoing ? "call.cancelled" : "call.missed";
    case "accepted": return "call.connected";
    default: return "call.ringing";
  }
}

export function CallHistory({ userId, onClose }: { userId: string; onClose: () => void }) {
  const { t, locale } = useLocale();
  const { supabase, calls, listen, refreshInbox } = useComms();
  const [rows, setRows] = useState<CallRow[]>();
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setRows(await listCalls(supabase));
      await markCallsSeen(supabase);
      refreshInbox();
    } catch {
      setFailed(true);
    }
  }, [supabase, refreshInbox]);

  useEffect(() => {
    void load();
    return listen((e) => { if (e.type === "call") void load(); });
  }, [load, listen]);

  return (
    <>
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-line pl-4 pr-2">
        <h2 className="text-base font-semibold">{t("call.history")}</h2>
        <IconButton label={t("action.back")} icon={<X />} onClick={onClose} />
      </header>
      {failed && !rows ? (
        <ErrorState onRetry={load} />
      ) : !rows ? (
        <div className="flex flex-col gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<Phone />} title={t("call.noHistory")} />
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
          {rows.map((call) => {
            const outgoing = call.caller_id === userId;
            const peer = outgoing ? call.receiver : call.caller;
            const missed = !outgoing && (call.status === "missed" || call.status === "cancelled");
            const Direction = missed ? PhoneMissed : outgoing ? PhoneOutgoing : PhoneIncoming;
            const Again = call.call_type === "video" ? Video : Phone;
            return (
              <li key={call.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar name={peer.name} src={peer.avatar_url ?? undefined} />
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-sm font-medium", missed && "text-danger")}>{peer.name}</p>
                  <p className="flex items-center gap-1 text-xs text-ink-muted">
                    <Direction className={cn("size-3.5 shrink-0", missed && "text-danger")} aria-hidden />
                    <span className="truncate">
                      {t(call.call_type === "video" ? "call.video" : "call.voice")} · {t(describe(call, outgoing))}
                      {call.duration !== null && ` · ${formatDuration(call.duration * 1000)}`}
                    </span>
                  </p>
                  <p className="text-2xs text-ink-subtle">
                    {new Date(call.started_at).toLocaleString(locale === "km" ? "km-KH" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Phnom_Penh" })}
                  </p>
                </div>
                <IconButton
                  label={`${t(call.call_type === "video" ? "call.video" : "call.voice")}: ${peer.name}`}
                  icon={<Again />}
                  onClick={() => {
                    onClose();
                    void calls?.start(call.conversation_id, { name: peer.name, avatarUrl: peer.avatar_url ?? undefined }, call.call_type);
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
