import type { CallStatus, CallType, WorkStatus } from "@fixnear/core";

/** JSON returned by the functions in supabase/migrations/0002_communication.sql. */
export interface PersonRow {
  id: string;
  name: string;
  avatar_url: string | null;
}

export interface CallRow {
  id: string;
  conversation_id: string;
  caller_id: string;
  receiver_id: string;
  call_type: CallType;
  status: CallStatus;
  started_at: string;
  answered_at: string | null;
  ended_at: string | null;
  /** Seconds, set when an answered call ends. */
  duration: number | null;
  seen_at: string | null;
  created_at: string;
  caller: PersonRow;
  receiver: PersonRow;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  message_type: "text" | "image" | "video" | "location" | "voice";
  body: string | null;
  storage_path: string | null;
  mime_type: string | null;
  file_size: number | null;
  duration_ms: number | null;
  lat: number | null;
  lng: number | null;
  created_at: string;
  read_at: string | null;
  /** Since migration 0019. */
  reply_to_id?: string | null;
}

export interface ConversationRow {
  id: string;
  peer_user_id: string | null;
  peer_role: "customer" | "technician";
  peer_name: string;
  peer_avatar: string | null;
  technician_id: string;
  verified: boolean;
  work_status: WorkStatus;
  unread: number;
  last_message: MessageRow | null;
}

export interface InboxStatus {
  unread: number;
  missed: number;
  incoming: CallRow | null;
}

/** Events the database sends to the private `user:<id>` topic. */
export type CommsEvent =
  /** sender_id is sent since migration 0016; older servers leave it out. */
  | { type: "message"; id: string; conversation_id: string; sender_id?: string }
  | { type: "message_deleted"; id: string; conversation_id: string }
  | { type: "read"; conversation_id: string; reader_id: string; read_at: string }
  | { type: "call"; call: CallRow }
  /** The connection came back: anything may have been missed. */
  | { type: "resync" };
