import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatMessage, Conversation, OutgoingMessage } from "@fixnear/core";
import { getSupabaseEnv } from "@fixnear/supabase/env";
import type { ConversationRow, MessageRow } from "../types";

export const PAGE_SIZE = 50;

/** Must match the bucket settings in 0002_communication.sql. */
const EXTENSIONS: Record<string, string> = {
  "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/aac": "aac",
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif", "image/heic": "heic", "image/heif": "heif",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/3gpp": "3gp",
};
const LIMITS = { voice: 10 * 1024 * 1024, media: 25 * 1024 * 1024 };

/** Returns why a message can't be sent, or null. Storage and the database check again. */
export function validateOutgoing(m: OutgoingMessage): string | null {
  if (m.kind === "text") return m.body.length > 4000 ? "Messages can be up to 4,000 characters." : null;
  if (m.kind === "location") return null;
  const file = m.kind === "voice" ? m.blob : m.file;
  if (!EXTENSIONS[file.type]) return "This file format isn't supported.";
  if (file.size > (m.kind === "voice" ? LIMITS.voice : LIMITS.media)) return "This file is too large.";
  return null;
}

export function toMessage(r: MessageRow): ChatMessage {
  const base = { id: r.id, conversationId: r.conversation_id, senderId: r.sender_id, sentAt: r.created_at, readAt: r.read_at ?? undefined, replyToId: r.reply_to_id ?? undefined };
  switch (r.message_type) {
    case "text": return { ...base, body: r.body ?? "" };
    case "location": return { ...base, attachment: { kind: "location", lat: r.lat!, lng: r.lng!, label: "Shared location" } };
    case "voice": return { ...base, attachment: { kind: "voice", durationMs: r.duration_ms! } };
    default: return { ...base, attachment: { kind: r.message_type, url: "" } };
  }
}

export function toConversation(r: ConversationRow): Conversation {
  const technician = r.peer_role === "technician";
  return {
    id: r.id,
    participant: {
      id: technician ? r.technician_id : r.peer_user_id!,
      userId: r.peer_user_id ?? undefined,
      name: r.peer_name,
      avatarUrl: r.peer_avatar ?? undefined,
      role: r.peer_role,
      workStatus: technician ? r.work_status : undefined,
      verified: technician && r.verified,
    },
    messages: r.last_message ? [toMessage(r.last_message)] : [],
    unread: r.unread,
  };
}

export async function startConversation(supabase: SupabaseClient, technicianId: string) {
  const { data, error } = await supabase.rpc("start_conversation", { p_technician_id: technicianId });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function listConversations(supabase: SupabaseClient, includeId?: string) {
  const { data, error } = await supabase.rpc("my_conversations", { p_include: includeId ?? null });
  if (error) throw new Error(error.message);
  return data as ConversationRow[];
}

/** One page, oldest first. */
export async function listMessages(supabase: SupabaseClient, conversationId: string, before?: string) {
  let query = supabase.from("messages").select("*").eq("conversation_id", conversationId);
  if (before) query = query.lt("created_at", before);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(PAGE_SIZE);
  if (error) throw new Error(error.message);
  return (data as MessageRow[]).reverse();
}

export async function getMessage(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase.from("messages").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as MessageRow | null;
}

export async function markConversationRead(supabase: SupabaseClient, conversationId: string) {
  const { error } = await supabase.rpc("mark_conversation_read", { p_conversation_id: conversationId });
  if (error) throw new Error(error.message);
}

/** Deletes one of the signer's own messages for both people, then its file (if any). */
export async function deleteMessage(supabase: SupabaseClient, id: string, bucket: "voice-messages" | "chat-media") {
  const { data, error } = await supabase.rpc("delete_message", { p_id: id });
  if (error) throw new Error(error.message);
  const path = data as string | null;
  if (!path) return;
  // The message is already gone; a file left behind is only wasted space.
  const { error: fileError } = await supabase.storage.from(bucket).remove([path]);
  if (fileError) console.warn("[comms] delete file", fileError.message);
}

/** Short-lived links to private photos and videos, keyed by storage path. */
export async function signMedia(supabase: SupabaseClient, paths: string[]) {
  const { data, error } = await supabase.storage.from("chat-media").createSignedUrls(paths, 3600);
  if (error) throw new Error(error.message);
  return new Map(data.flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [])));
}

export async function downloadVoice(supabase: SupabaseClient, path: string) {
  const { data, error } = await supabase.storage.from("voice-messages").download(path);
  if (error) throw new Error(error.message);
  return data;
}

/**
 * Uploads (if needed) and saves one message. Safe to call again with the same
 * id after a failure: neither the file nor the message is duplicated.
 */
export async function deliverMessage(supabase: SupabaseClient, id: string, conversationId: string, m: OutgoingMessage, onProgress: (ratio: number) => void) {
  const args: Record<string, unknown> = { p_id: id, p_conversation_id: conversationId, p_type: m.kind };
  // Only sent when replying, so plain messages keep working before migration 0019 is run.
  if (m.replyToId) args.p_reply_to = m.replyToId;
  if (m.kind === "text") args.p_body = m.body;
  else if (m.kind === "location") Object.assign(args, { p_lat: m.lat, p_lng: m.lng });
  else {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error("Sign in again to send messages.");
    const file = m.kind === "voice" ? m.blob : m.file;
    const path = `${conversationId}/${data.session.user.id}/${id}.${EXTENSIONS[file.type]}`;
    await upload(m.kind === "voice" ? "voice-messages" : "chat-media", path, file, data.session.access_token, onProgress);
    args.p_storage_path = path;
    if (m.kind === "voice") args.p_duration_ms = m.durationMs;
  }
  const { data, error } = await supabase.rpc("send_message", args);
  if (error) throw new Error(error.message);
  return data as MessageRow;
}

/** supabase-js uploads report no progress, so this calls the same Storage endpoint with XHR. */
function upload(bucket: string, path: string, file: Blob, accessToken: string, onProgress: (ratio: number) => void) {
  const { url, publishableKey } = getSupabaseEnv();
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${url}/storage/v1/object/${bucket}/${path}`);
    xhr.setRequestHeader("apikey", publishableKey);
    xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.timeout = 5 * 60 * 1000;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      // "Duplicate": an earlier try uploaded the file but failed afterwards.
      if (xhr.status < 300 || /Duplicate|already exists/i.test(xhr.responseText)) resolve();
      else reject(new Error(`Upload failed (${xhr.status})`));
    };
    xhr.onerror = xhr.ontimeout = () => reject(new Error("Upload failed. Check your connection."));
    xhr.send(file);
  });
}
