"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChatMessage, Conversation, OutgoingMessage } from "@fixnear/core";
import { useToast } from "@fixnear/ui";
import { useComms } from "../provider";
import * as api from "../services/messages";
import type { MessageRow } from "../types";

/** Threads fetched in the background as soon as the list arrives. */
const PRELOAD = 8;

/** crypto.randomUUID only exists on secure pages; chat should also work over plain http on a LAN. */
function uuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Adds or updates messages by id. Keeps a photo's working URL instead of loading it again. */
function merge(current: ChatMessage[], incoming: ChatMessage[]) {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) {
    const old = byId.get(m.id)?.attachment;
    const keepUrl = old && "url" in old && old.url && m.attachment && "url" in m.attachment && !m.attachment.url;
    byId.set(m.id, keepUrl ? { ...m, attachment: old } : m);
  }
  return [...byId.values()].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
}

const lastAt = (c: Conversation) => Date.parse(c.messages.at(-1)?.sentAt ?? "") || 0;

/** Conversations, messages and sending for the signed-in user, kept live by Realtime events. */
export function useChat(userId: string, openTechnicianId?: string) {
  const { supabase, listen } = useComms();
  const toast = useToast();
  const [list, setList] = useState<Conversation[]>();
  const [messages, setMessages] = useState<Record<string, ChatMessage[]>>({});
  const [hasMore, setHasMore] = useState<Record<string, boolean>>({});
  const [openId, setOpenId] = useState<string>();
  const [error, setError] = useState<string>();
  const [visibleId, setVisibleThread] = useState<string>();
  const [pageVisible, setPageVisible] = useState(true);
  const openIdRef = useRef<string | undefined>(undefined);
  const loaded = useRef(new Set<string>());
  const outbox = useRef(new Map<string, { conversationId: string; message: OutgoingMessage }>());
  const voicePaths = useRef(new Map<string, string>());
  const voiceUrls = useRef(new Map<string, string>());
  const localUrls = useRef<string[]>([]);

  useEffect(() => {
    const voices = voiceUrls.current;
    const locals = localUrls.current;
    return () => {
      [...voices.values(), ...locals].forEach((u) => URL.revokeObjectURL(u));
      voices.clear();
      locals.length = 0;
    };
  }, []);

  const add = useCallback((conversationId: string, items: ChatMessage[]) => {
    setMessages((all) => ({ ...all, [conversationId]: merge(all[conversationId] ?? [], items) }));
  }, []);

  const drop = useCallback((conversationId: string, id: string) => {
    setMessages((all) => ({ ...all, [conversationId]: (all[conversationId] ?? []).filter((m) => m.id !== id) }));
    setList((l) => l?.map((c) => (c.id === conversationId ? { ...c, messages: c.messages.filter((m) => m.id !== id) } : c)));
  }, []);

  const addRows = useCallback(async (conversationId: string, rows: MessageRow[]) => {
    for (const r of rows) if (r.message_type === "voice" && r.storage_path) voicePaths.current.set(r.id, r.storage_path);
    add(conversationId, rows.map(api.toMessage));
    const media = rows.filter((r) => r.message_type === "image" || r.message_type === "video");
    if (!media.length) return;
    const urls = await api.signMedia(supabase, media.map((r) => r.storage_path!));
    add(conversationId, media.map((r) => ({ ...api.toMessage(r), attachment: { kind: r.message_type as "image" | "video", url: urls.get(r.storage_path!) ?? "" } })));
  }, [supabase, add]);

  const loadList = useCallback(async () => {
    const rows = await api.listConversations(supabase, openIdRef.current);
    setList(rows.map(api.toConversation));
  }, [supabase]);

  const loadThread = useCallback(async (conversationId: string, before?: string) => {
    const first = !loaded.current.has(conversationId);
    let rows: MessageRow[];
    try {
      rows = await api.listMessages(supabase, conversationId, before);
    } catch (e) {
      // Stop showing the loading state; the next resync tries again.
      if (first) setHasMore((h) => ({ ...h, [conversationId]: false }));
      throw e;
    }
    loaded.current.add(conversationId);
    if (before || first) setHasMore((h) => ({ ...h, [conversationId]: rows.length === api.PAGE_SIZE }));
    await addRows(conversationId, rows);
  }, [supabase, addRows]);

  const quietly = useCallback((job: Promise<unknown>) => void job.catch((e) => console.warn("[comms] chat", e)), []);

  /** Fetches a thread's first page once, even when asked several times at once. */
  const requested = useRef(new Set<string>());
  const ensureThread = useCallback((conversationId: string) => {
    if (requested.current.has(conversationId)) return;
    requested.current.add(conversationId);
    quietly(loadThread(conversationId).catch((e) => {
      requested.current.delete(conversationId);
      throw e;
    }));
  }, [loadThread, quietly]);

  const reload = useCallback(async () => {
    setError(undefined);
    try {
      if (openTechnicianId) {
        openIdRef.current = await api.startConversation(supabase, openTechnicianId);
        setOpenId(openIdRef.current);
      }
      await loadList();
    } catch (e) {
      setError((e as Error).message);
    }
  }, [supabase, openTechnicianId, loadList]);
  useEffect(() => void reload(), [reload]);

  useEffect(() => listen((event) => {
    if (event.type === "message") {
      quietly(loadList());
      quietly(api.getMessage(supabase, event.id).then((row) => row && addRows(row.conversation_id, [row])));
    } else if (event.type === "message_deleted") {
      quietly(loadList());
      drop(event.conversation_id, event.id);
    } else if (event.type === "read") {
      if (event.reader_id === userId) return quietly(loadList());
      setMessages((all) => ({
        ...all,
        [event.conversation_id]: (all[event.conversation_id] ?? []).map((m) => (m.senderId === userId && !m.readAt && !m.delivery ? { ...m, readAt: event.read_at } : m)),
      }));
    } else if (event.type === "resync") {
      quietly(loadList());
      loaded.current.forEach((id) => quietly(loadThread(id)));
    }
  }), [listen, supabase, userId, loadList, loadThread, addRows, quietly, drop]);

  useEffect(() => {
    if (visibleId) ensureThread(visibleId);
  }, [visibleId, ensureThread]);

  // Preload the most recent threads so opening one shows its messages at once.
  const preloaded = useRef(false);
  useEffect(() => {
    if (!list || preloaded.current) return;
    preloaded.current = true;
    if (openIdRef.current) ensureThread(openIdRef.current);
    [...list]
      .sort((a, b) => lastAt(b) - lastAt(a))
      .slice(0, PRELOAD)
      .forEach((c) => ensureThread(c.id));
  }, [list, ensureThread]);

  useEffect(() => {
    const update = () => setPageVisible(document.visibilityState === "visible");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  // Messages count as read only while their thread is really on screen.
  const visibleUnread = list?.find((c) => c.id === visibleId)?.unread ?? 0;
  useEffect(() => {
    if (!visibleId || !pageVisible || !visibleUnread) return;
    setList((l) => l?.map((c) => (c.id === visibleId ? { ...c, unread: 0 } : c)));
    quietly(api.markConversationRead(supabase, visibleId));
  }, [visibleId, pageVisible, visibleUnread, supabase, quietly]);

  // ---------- Sending ----------

  const setDelivery = useCallback((conversationId: string, id: string, delivery: ChatMessage["delivery"]) => {
    setMessages((all) => ({ ...all, [conversationId]: (all[conversationId] ?? []).map((m) => (m.id === id && m.delivery ? { ...m, delivery } : m)) }));
  }, []);

  const deliver = useCallback(async (id: string) => {
    const item = outbox.current.get(id);
    if (!item) return;
    const { conversationId, message } = item;
    const isFile = message.kind !== "text" && message.kind !== "location";
    setDelivery(conversationId, id, { state: "sending", progress: isFile ? 0 : undefined });
    try {
      const row = await api.deliverMessage(supabase, id, conversationId, message, (progress) => setDelivery(conversationId, id, { state: "sending", progress }));
      outbox.current.delete(id);
      await addRows(conversationId, [row]);
    } catch (e) {
      console.warn("[comms] send", e);
      if (outbox.current.has(id)) setDelivery(conversationId, id, { state: "failed" });
    }
  }, [supabase, addRows, setDelivery]);

  const send = useCallback((conversationId: string, message: OutgoingMessage) => {
    const problem = api.validateOutgoing(message);
    if (problem) return toast({ tone: "error", title: "Couldn't send", description: problem });
    const id = uuid();
    const local: ChatMessage = { id, conversationId, senderId: userId, sentAt: new Date().toISOString(), replyToId: message.replyToId, delivery: { state: "sending" } };
    if (message.kind === "text") local.body = message.body;
    else if (message.kind === "location") local.attachment = { kind: "location", lat: message.lat, lng: message.lng, label: "Shared location" };
    else if (message.kind === "voice") {
      voiceUrls.current.set(id, URL.createObjectURL(message.blob));
      local.attachment = { kind: "voice", durationMs: message.durationMs };
    } else {
      const url = URL.createObjectURL(message.file);
      localUrls.current.push(url);
      local.attachment = { kind: message.kind, url, name: message.file.name };
    }
    outbox.current.set(id, { conversationId, message });
    add(conversationId, [local]);
    void deliver(id);
  }, [userId, add, deliver, toast]);

  const discard = useCallback((id: string) => {
    const item = outbox.current.get(id);
    if (!item) return;
    outbox.current.delete(id);
    setMessages((all) => ({ ...all, [item.conversationId]: (all[item.conversationId] ?? []).filter((m) => m.id !== id) }));
  }, []);

  /** Deletes a sent message for both people. */
  const remove = useCallback(async (id: string) => {
    const message = [...Object.values(messages).flat(), ...(list ?? []).flatMap((c) => c.messages)].find((m) => m.id === id);
    if (!message || message.delivery) return;
    const conversationId = message.conversationId;
    try {
      await api.deleteMessage(supabase, id, message.attachment?.kind === "voice" ? "voice-messages" : "chat-media");
      drop(conversationId, id);
      quietly(loadList());
    } catch (e) {
      toast({ tone: "error", title: "Couldn't delete", description: (e as Error).message });
    }
  }, [messages, list, supabase, drop, loadList, quietly, toast]);

  const loadOlder = useCallback((conversationId: string) => {
    const oldest = messages[conversationId]?.find((m) => !m.delivery);
    if (oldest) quietly(loadThread(conversationId, oldest.sentAt));
  }, [messages, loadThread, quietly]);

  /** Downloads a private recording once, as the signed-in user. */
  const loadVoice = useCallback(async (message: ChatMessage) => {
    const cached = voiceUrls.current.get(message.id);
    if (cached) return cached;
    const path = voicePaths.current.get(message.id);
    if (!path) throw new Error("Recording not found");
    const url = URL.createObjectURL(await api.downloadVoice(supabase, path));
    voiceUrls.current.set(message.id, url);
    return url;
  }, [supabase]);

  const conversations = useMemo(
    () => list?.map((c) => ({ ...c, messages: merge(c.messages, messages[c.id] ?? []), hasMore: hasMore[c.id], loading: !(c.id in hasMore) })),
    [list, messages, hasMore],
  );

  return { conversations, openId, error, reload, send, retry: deliver, discard, remove, loadOlder, loadVoice, visibleId, setVisibleThread };
}
