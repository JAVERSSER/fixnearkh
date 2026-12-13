"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { Conversation } from "@fixnear/core";
import type { TypingKind } from "@fixnear/ui";
import { useComms } from "../provider";
import { openPrivateChannel } from "../lib/channel";

/** Re-sent this often while typing/recording, so a dropped event heals itself. */
const HEARTBEAT_MS = 3000;
/** A typed draft with no keystrokes for this long counts as stopped. */
const TEXT_IDLE_MS = 4000;
/** Someone's indicator disappears if no heartbeat arrives for this long. */
const EXPIRE_MS = 6500;

/**
 * supabase.channel() hands back the same object for the same topic, so send-only
 * channels are shared and counted: one is removed only when nobody uses it any more.
 */
const senders = new Map<string, { channel: RealtimeChannel; users: number }>();
function acquireSender(supabase: SupabaseClient, topic: string) {
  const entry = senders.get(topic) ?? { channel: supabase.channel(topic, { config: { private: true } }), users: 0 };
  entry.users++;
  senders.set(topic, entry);
  return entry.channel;
}
function releaseSender(supabase: SupabaseClient, topic: string) {
  // A short delay lets a final "stopped" go out first.
  setTimeout(() => {
    const entry = senders.get(topic);
    if (!entry || --entry.users > 0) return;
    senders.delete(topic);
    void supabase.removeChannel(entry.channel);
  }, 3000);
}

type TypingEvent = { conversation_id: string; user_id: string; kind: TypingKind | null; at: number };

/**
 * Typing indicators over per-user inboxes (migration 0018): this client listens on
 * typing:<own id> for every conversation at once, and sends to typing:<peer id> by
 * REST without joining it. Nothing is stored.
 *
 * `peers` maps conversation id → what the other person is doing there.
 * Call `notify` as the viewer types or records in the visible conversation.
 */
export function useTyping(userId: string, conversations: Conversation[] | undefined, visibleId: string | undefined) {
  const { supabase, listen } = useComms();
  const [peers, setPeers] = useState<Partial<Record<string, TypingKind>>>({});
  const conversationsRef = useRef(conversations);
  useEffect(() => { conversationsRef.current = conversations; }, [conversations]);

  const clearPeer = useCallback((conversationId: string) => {
    setPeers((p) => {
      if (!(conversationId in p)) return p;
      const next = { ...p };
      delete next[conversationId];
      return next;
    });
  }, []);

  // ---------- Receiving: one channel for all conversations ----------
  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const lastAt = new Map<string, number>();
    const leave = openPrivateChannel(supabase, `typing:${userId}`, {}, (ch) => {
      ch.on("broadcast", { event: "typing" }, ({ payload }) => {
        const e = payload as TypingEvent;
        // Only accept it from the other person in that very conversation.
        const c = conversationsRef.current?.find((x) => x.id === e.conversation_id);
        if (!c || e.user_id === userId || (c.participant.userId && c.participant.userId !== e.user_id)) return;
        // REST sends can arrive out of order: ignore anything older than what we have.
        if ((lastAt.get(c.id) ?? 0) > e.at) return;
        lastAt.set(c.id, e.at);
        clearTimeout(timers.get(c.id));
        if (!e.kind) return clearPeer(c.id);
        const kind = e.kind;
        setPeers((p) => (p[c.id] === kind ? p : { ...p, [c.id]: kind }));
        timers.set(c.id, setTimeout(() => clearPeer(c.id), EXPIRE_MS));
      });
    });
    return () => {
      timers.forEach(clearTimeout);
      leave();
      setPeers({});
    };
  }, [supabase, userId, clearPeer]);

  // A new message from them ends their "typing…" right away.
  useEffect(() => listen((event) => {
    if (event.type === "message" && event.sender_id && event.sender_id !== userId) clearPeer(event.conversation_id);
  }), [listen, userId, clearPeer]);

  // ---------- Sending: to the visible conversation's other person ----------
  const peerUserId = conversations?.find((c) => c.id === visibleId)?.participant.userId;
  const target = useRef<{ conversationId: string; channel: RealtimeChannel } | null>(null);
  const mine = useRef<{ kind: TypingKind | null; sentAt: number; activeAt: number }>({ kind: null, sentAt: 0, activeAt: 0 });

  const broadcast = useCallback((kind: TypingKind | null) => {
    mine.current.kind = kind;
    mine.current.sentAt = Date.now();
    const t = target.current;
    if (!t) return;
    const payload: TypingEvent = { conversation_id: t.conversationId, user_id: userId, kind, at: Date.now() };
    void supabase.realtime.setAuth()
      .then(() => t.channel.httpSend("typing", payload))
      .catch(() => {}); // an indicator is best-effort
  }, [supabase, userId]);

  useEffect(() => {
    if (!visibleId || !peerUserId) return;
    const topic = `typing:${peerUserId}`;
    const channel = acquireSender(supabase, topic);
    target.current = { conversationId: visibleId, channel };

    // Heartbeat while active; a text draft left alone goes quiet by itself.
    const timer = setInterval(() => {
      const m = mine.current;
      if (!m.kind) return;
      const now = Date.now();
      if (m.kind === "text" && now - m.activeAt > TEXT_IDLE_MS) broadcast(null);
      else if (now - m.sentAt >= HEARTBEAT_MS) broadcast(m.kind);
    }, 1000);

    return () => {
      clearInterval(timer);
      if (mine.current.kind) broadcast(null);
      target.current = null;
      releaseSender(supabase, topic);
    };
  }, [supabase, visibleId, peerUserId, broadcast]);

  /** Cheap to call on every keystroke: only changes (and heartbeats) go over the network. */
  const notify = useCallback((conversationId: string, kind: TypingKind | null) => {
    if (conversationId !== target.current?.conversationId) return;
    if (kind) mine.current.activeAt = Date.now();
    if (kind !== mine.current.kind) broadcast(kind);
  }, [broadcast]);

  return { peers, notify };
}
