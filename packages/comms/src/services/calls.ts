import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallType } from "@fixnear/core";
import { getSupabaseEnv } from "@fixnear/supabase/env";
import type { CallRow, InboxStatus } from "../types";

export type CallAction = "ring" | "accept" | "hangup" | "timeout" | "fail";

async function rpc<T>(supabase: SupabaseClient, name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const startCall = (s: SupabaseClient, conversationId: string, type: CallType) =>
  rpc<CallRow>(s, "start_call", { p_conversation_id: conversationId, p_type: type });
export const updateCall = (s: SupabaseClient, callId: string, action: CallAction) =>
  rpc<CallRow>(s, "update_call", { p_call_id: callId, p_action: action });
export const callHeartbeat = (s: SupabaseClient, callId: string) => rpc<CallRow | null>(s, "call_heartbeat", { p_call_id: callId });
export const listCalls = (s: SupabaseClient) => rpc<CallRow[]>(s, "my_calls");
export const getInboxStatus = (s: SupabaseClient) => rpc<InboxStatus>(s, "my_inbox_status");
export const markCallsSeen = (s: SupabaseClient) => rpc<null>(s, "mark_calls_seen");

/** Ends a call while the page is closing: `keepalive` lets the request outlive it. */
export function hangupOnUnload(callId: string, accessToken: string) {
  const { url, publishableKey } = getSupabaseEnv();
  void fetch(`${url}/rest/v1/rpc/update_call`, {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json", apikey: publishableKey, Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ p_call_id: callId, p_action: "hangup" }),
  }).catch(() => {});
}

const STUN_ONLY: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];

/** STUN/TURN servers from our own /api/ice route, which keeps TURN secrets on the server. */
export async function getIceServers(): Promise<RTCIceServer[]> {
  try {
    const response = await fetch("/api/ice", { cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return ((await response.json()) as { iceServers: RTCIceServer[] }).iceServers;
  } catch (e) {
    console.warn("[comms] TURN settings unavailable, using STUN only", e);
    return STUN_ONLY;
  }
}
