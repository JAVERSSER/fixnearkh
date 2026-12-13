"use server";

import { can } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";
import { getAdminSession } from "./data";

/*
 * Read-only view of customer ↔ technician chats (migration 0029).
 * The database checks chats.monitor again on every call.
 */

export type ChatSide = "customer" | "technician";

export type ChatConversation = {
  id: string;
  customerId: string;
  customerName: string;
  customerAvatar: string | null;
  technicianId: string;
  technicianName: string;
  technicianAvatar: string | null;
  createdAt: string;
  lastActivityAt: string;
  messages: number;
  media: number;
  unread: number;
  /** Messages the sender deleted (kept for admins since 0031). */
  deleted: number;
  calls: number;
  missedCalls: number;
  last: { type: string; body: string | null; from: ChatSide; at: string } | null;
};

export type ChatMessage = {
  id: string;
  from: ChatSide;
  type: "text" | "image" | "video" | "location" | "voice";
  body: string | null;
  /** Signed URL for photos, videos and voice messages (valid for an hour). */
  url: string | null;
  durationMs: number | null;
  lat: number | null;
  lng: number | null;
  at: string;
  readAt: string | null;
  replyToId: string | null;
  /** Set when the sender deleted it: the customer and technician no longer see it. */
  deletedAt: string | null;
};

export type ChatCall = {
  id: string;
  from: ChatSide;
  type: "voice" | "video";
  status: string;
  at: string;
  duration: number | null;
};

export type ChatThread = {
  id: string;
  customerName: string;
  technicianName: string;
  messages: ChatMessage[];
  calls: ChatCall[];
};

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

type ListRow = {
  id: string; customer_id: string; customer_name: string; customer_avatar: string | null; technician_id: string; technician_name: string; technician_avatar: string | null;
  created_at: string; last_activity_at: string; message_count: number; media_count: number; unread_count: number; deleted_count?: number; call_count: number; missed_calls: number;
  last_type: string | null; last_body: string | null; last_sender: ChatSide | null; last_at: string | null;
};

type ThreadJson = {
  id: string; customer_name: string; technician_name: string;
  messages: { id: string; sender_role: ChatSide; message_type: ChatMessage["type"]; body: string | null; storage_path: string | null; duration_ms: number | null; lat: number | null; lng: number | null; created_at: string; read_at: string | null; reply_to_id: string | null; deleted_at?: string | null }[];
  calls: { id: string; caller_role: ChatSide; call_type: ChatCall["type"]; status: string; started_at: string; duration: number | null }[];
};

async function allowed() {
  const session = await getAdminSession();
  return session.status === "admin" && can(session.admin.role, "chats.monitor");
}

function explain(error: { code?: string; message: string }) {
  return error.code === "PGRST202" ? "Run supabase/migrations/0029_admin_chat_monitor.sql in Supabase first." : error.message;
}

export async function listChatConversations(): Promise<Result<ChatConversation[]>> {
  if (!(await allowed())) return { ok: false, error: "Your role can't read chats." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_chat_conversations");
  if (error) return { ok: false, error: explain(error) };
  return {
    ok: true,
    data: (data as ListRow[]).map((r) => ({
      id: r.id,
      customerId: r.customer_id,
      customerName: r.customer_name,
      customerAvatar: r.customer_avatar,
      technicianId: r.technician_id,
      technicianName: r.technician_name,
      technicianAvatar: r.technician_avatar,
      createdAt: r.created_at,
      lastActivityAt: r.last_activity_at,
      messages: Number(r.message_count),
      media: Number(r.media_count),
      unread: Number(r.unread_count),
      deleted: Number(r.deleted_count ?? 0),
      calls: Number(r.call_count),
      missedCalls: Number(r.missed_calls),
      last: r.last_at && r.last_type && r.last_sender ? { type: r.last_type, body: r.last_body, from: r.last_sender, at: r.last_at } : null,
    })),
  };
}

/** One conversation. `log` records "chat.viewed" in the audit log: pass it when an admin opens the chat, not on refreshes. */
export async function getChatThread(conversationId: string, log: boolean): Promise<Result<ChatThread | null>> {
  if (!(await allowed())) return { ok: false, error: "Your role can't read chats." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_chat_thread", { p_conversation_id: conversationId, p_log: log });
  if (error) return { ok: false, error: explain(error) };
  const t = data as ThreadJson | null;
  if (!t) return { ok: true, data: null };

  // Signed URLs for files, one request per bucket.
  const sign = async (bucket: "chat-media" | "voice-messages", paths: string[]) => {
    if (!paths.length) return new Map<string, string>();
    const { data: urls } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
    return new Map((urls ?? []).flatMap((u) => (u.path && u.signedUrl ? [[u.path, u.signedUrl] as const] : [])));
  };
  const files = t.messages.filter((m) => m.storage_path);
  const [media, voice] = await Promise.all([
    sign("chat-media", files.filter((m) => m.message_type !== "voice").map((m) => m.storage_path!)),
    sign("voice-messages", files.filter((m) => m.message_type === "voice").map((m) => m.storage_path!)),
  ]);

  return {
    ok: true,
    data: {
      id: t.id,
      customerName: t.customer_name,
      technicianName: t.technician_name,
      messages: t.messages.map((m) => ({
        id: m.id,
        from: m.sender_role,
        type: m.message_type,
        body: m.body,
        url: m.storage_path ? ((m.message_type === "voice" ? voice : media).get(m.storage_path) ?? null) : null,
        durationMs: m.duration_ms,
        lat: m.lat,
        lng: m.lng,
        at: m.created_at,
        readAt: m.read_at,
        replyToId: m.reply_to_id,
        deletedAt: m.deleted_at ?? null,
      })),
      calls: t.calls.map((c) => ({ id: c.id, from: c.caller_role, type: c.call_type, status: c.status, at: c.started_at, duration: c.duration })),
    },
  };
}
