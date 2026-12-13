"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@fixnear/supabase/client";
import { playUiSound, useToast } from "@fixnear/ui";
import { CallOverlay } from "./components/call-overlay";
import { CallManager } from "./lib/call-manager";
import { openPrivateChannel } from "./lib/channel";
import { getInboxStatus } from "./services/calls";
import { getMessage } from "./services/messages";
import type { CommsEvent } from "./types";

type Comms = {
  supabase: SupabaseClient;
  /** undefined while the session loads, null when signed out. */
  userId: string | null | undefined;
  calls: CallManager | null;
  unread: number;
  missed: number;
  refreshInbox: () => void;
  /** Listens to this user's private events; returns an unsubscribe function. */
  listen: (listener: (event: CommsEvent) => void) => () => void;
};

const CommsContext = createContext<Comms | null>(null);

export function useComms() {
  const ctx = useContext(CommsContext);
  if (!ctx) throw new Error("useComms must be used inside <CommsProvider>");
  return ctx;
}

/** Keeps the signed-in user reachable on every page: calls ring anywhere in the app. */
export function CommsProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [supabase] = useState<SupabaseClient>(() => createClient());
  const [userId, setUserId] = useState<string | null>();
  const [calls, setCalls] = useState<CallManager | null>(null);
  const [inbox, setInbox] = useState({ unread: 0, missed: 0 });
  const token = useRef<string | undefined>(undefined);
  const manager = useRef<CallManager | null>(null);
  const listeners = useRef(new Set<(event: CommsEvent) => void>());

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      token.current = session?.access_token;
      setUserId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, [supabase]);

  const refreshInbox = useCallback(() => {
    if (!token.current) return;
    getInboxStatus(supabase).then(({ unread, missed, incoming }) => {
      setInbox({ unread, missed });
      if (incoming) manager.current?.receive(incoming);
    }).catch((e) => console.warn("[comms] inbox", e));
  }, [supabase]);

  const listen = useCallback((listener: (event: CommsEvent) => void) => {
    listeners.current.add(listener);
    return () => void listeners.current.delete(listener);
  }, []);

  useEffect(() => {
    if (!userId) return;
    const emit = (event: CommsEvent) => listeners.current.forEach((l) => l(event));
    const current = new CallManager(supabase, userId, () => token.current, (description) => toast({ tone: "error", title: "Call not connected", description }), refreshInbox);
    manager.current = current;
    setCalls(current);

    const leaveUser = openPrivateChannel(supabase, `user:${userId}`, {}, (channel) => {
      channel
        .on("broadcast", { event: "message" }, ({ payload }) => {
          const event = payload as { id: string; conversation_id: string; sender_id?: string };
          emit({ type: "message", ...event });
          refreshInbox();
          // The same event also reaches the sender's own tabs: chime only for someone else's message.
          // Before migration 0016 the event has no sender_id, so look the message up instead.
          const sender = event.sender_id ? Promise.resolve(event.sender_id) : getMessage(supabase, event.id).then((row) => row?.sender_id);
          sender.then((id) => { if (id && id !== userId) playUiSound("message-received"); }).catch(() => {});
        })
        .on("broadcast", { event: "message_deleted" }, ({ payload }) => {
          emit({ type: "message_deleted", ...(payload as { id: string; conversation_id: string }) });
          refreshInbox();
        })
        .on("broadcast", { event: "read" }, ({ payload }) => {
          emit({ type: "read", ...(payload as { conversation_id: string; reader_id: string; read_at: string }) });
          refreshInbox();
        })
        .on("broadcast", { event: "call" }, ({ payload }) => {
          const call = payload as Extract<CommsEvent, { type: "call" }>["call"];
          current.receive(call);
          emit({ type: "call", call });
          if (call.status === "missed" || call.status === "cancelled") refreshInbox();
        });
    }, () => {
      // First connection and every reconnection: catch up on anything missed.
      refreshInbox();
      emit({ type: "resync" });
    });

    const leavePresence = openPrivateChannel(supabase, `presence:${userId}`, { presence: { key: Math.random().toString(36).slice(2) } }, (channel) => {
      channel.on("presence", { event: "sync" }, () => {});
    }, (channel) => void channel.track({ online: true }));

    return () => {
      leaveUser();
      leavePresence();
      current.dispose();
      manager.current = null;
      setCalls(null);
      setInbox({ unread: 0, missed: 0 });
    };
  }, [supabase, userId, refreshInbox, toast]);

  // "(3) FixNear KH" in the browser tab: the same count as the Messages badge.
  // Next.js rewrites the title on every navigation, so watch <head> and put the count back.
  useEffect(() => {
    const count = inbox.unread + inbox.missed;
    const strip = (title: string) => title.replace(/^\(\d+\+?\) /, "");
    const apply = () => {
      const base = strip(document.title);
      const next = count > 0 ? `(${count > 99 ? "99+" : count}) ${base}` : base;
      if (document.title !== next) document.title = next;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      observer.disconnect();
      document.title = strip(document.title);
    };
  }, [inbox.unread, inbox.missed]);

  const value = useMemo(() => ({ supabase, userId, calls, ...inbox, refreshInbox, listen }), [supabase, userId, calls, inbox, refreshInbox, listen]);
  return (
    <CommsContext.Provider value={value}>
      {children}
      {calls && <CallOverlay calls={calls} />}
    </CommsContext.Provider>
  );
}
