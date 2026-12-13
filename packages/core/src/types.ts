/** Domain types shared by all three FixNear KH applications. */

export type Locale = "en" | "km";
export type LatLng = { lat: number; lng: number };

export type CategorySlug =
  | "electrical"
  | "plumbing"
  | "air-conditioning"
  | "computer-repair"
  | "networking"
  | "cctv"
  | "home-appliances"
  | "construction-painting"
  | "motorbike-repair"
  | "general-maintenance";

export type WorkStatus = "online" | "busy" | "away" | "offline";

export type VerificationStatus =
  | "draft"
  | "submitted"
  | "under_review"
  | "more_info_required"
  | "approved"
  | "rejected"
  | "suspended"
  | "expired";

export type JobStatus =
  | "pending"
  | "accepted"
  | "on_the_way"
  | "arrived"
  | "working"
  | "awaiting_confirmation"
  | "completed"
  | "cancelled"
  | "disputed";

export interface Review {
  id: string;
  author: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface Technician {
  id: string;
  name: string;
  nameKm?: string;
  photoUrl?: string;
  verified: boolean;
  categories: CategorySlug[];
  rating: number;
  reviewCount: number;
  yearsExperience: number;
  /** Starting price in USD; null when quoted on inspection. */
  startingPrice: number | null;
  workStatus: WorkStatus;
  /** Where customers see them: the live GPS fix while it's fresh, otherwise `baseLocation`. */
  location: LatLng;
  /** The pin the technician set in their profile. */
  baseLocation?: LatLng;
  /** When `location` is a live GPS fix (0020): the time of that fix. */
  liveAt?: string;
  district: string;
  skills: string[];
  bio: string;
  serviceAreas: string[];
  workingHours: string;
  completedJobs: number;
  responseMinutes: number;
  portfolio: { id: string; title: string; tone: string }[];
  reviews: Review[];
}

export interface Job {
  id: string;
  code: string;
  title: string;
  category: CategorySlug;
  status: JobStatus;
  customerName: string;
  technicianName: string;
  technicianId: string;
  district: string;
  scheduledFor: string;
  createdAt: string;
  /** Final service value in USD (set when technician submits completion). */
  amount: number | null;
  distanceKm: number;
  description: string;
}

export interface VerificationDocument {
  id: string;
  requirement: string;
  fileName: string;
  kind: "image" | "pdf";
  status: "pending" | "accepted" | "rejected";
  uploadedAt: string;
  expiresAt?: string;
}

export interface VerificationApplication {
  id: string;
  technicianName: string;
  phone: string;
  district: string;
  categories: CategorySlug[];
  yearsExperience: number;
  status: VerificationStatus;
  submittedAt: string;
  skills: string[];
  documents: VerificationDocument[];
  notes?: string;
}

/* ---------- Chat ---------- */

export type ChatAttachment =
  /** `url` is empty while a private file's signed link is loading. */
  | { kind: "image"; url: string; name?: string }
  | { kind: "video"; url: string; name?: string }
  | { kind: "voice"; durationMs: number }
  | { kind: "location"; lat: number; lng: number; label?: string };

export interface ChatMessage {
  id: string;
  conversationId: string;
  /** Account id of the sender; compare with the viewer's own id. */
  senderId: string;
  body?: string;
  attachment?: ChatAttachment;
  sentAt: string;
  readAt?: string;
  /** The message this one answers (same conversation). */
  replyToId?: string;
  /** Only on messages that have not reached the server yet. */
  delivery?: { state: "sending" | "failed"; /** Upload progress, 0–1. */ progress?: number };
}

/** What the composer hands over to be sent; `replyToId` when it answers a message. */
export type OutgoingMessage = (
  | { kind: "text"; body: string }
  | { kind: "location"; lat: number; lng: number }
  | { kind: "image" | "video"; file: File }
  | { kind: "voice"; blob: Blob; durationMs: number }
) & { replyToId?: string };

export interface ChatParticipant {
  /** Technician id, or the customer's account id. */
  id: string;
  /** Account id for calls and presence; missing when a technician has no account yet. */
  userId?: string;
  name: string;
  avatarUrl?: string;
  role: "customer" | "technician";
  workStatus?: WorkStatus;
  verified?: boolean;
}

export interface Conversation {
  id: string;
  participant: ChatParticipant;
  /** Job this conversation is about, when there is one. */
  job?: { id: string; code: string; title: string };
  messages: ChatMessage[];
  /** Messages from the other participant not yet read by the viewer. */
  unread: number;
  /** Older messages can be loaded. */
  hasMore?: boolean;
  /** The thread's messages are still being fetched (only the preview is known). */
  loading?: boolean;
}

/* ---------- Calls ---------- */

export type CallType = "voice" | "video";
export type CallStatus = "initiated" | "ringing" | "accepted" | "rejected" | "missed" | "cancelled" | "ended" | "failed";
