import type { CategorySlug, Job, JobStatus, LatLng, Review, Technician, VerificationStatus, WorkStatus } from "./types";
import { ADDRESS_HIDDEN_LABEL, isPlaceholder, parseCoordinates, technicianCanSeeAddress, type PreferredTime } from "./request";

/**
 * Row shapes of the Supabase tables (supabase/migrations/0001_init.sql)
 * and mappers to the domain types the UI already uses.
 */
export interface TechnicianRow {
  id: string;
  name: string;
  name_km: string | null;
  photo_url: string | null;
  verified: boolean;
  verification_status: VerificationStatus;
  categories: string[];
  rating: number | string;
  review_count: number;
  years_experience: number;
  starting_price: number | string | null;
  work_status: WorkStatus;
  lat: number;
  lng: number;
  /** Live GPS while Online/Busy (0020). */
  live_lat?: number | null;
  live_lng?: number | null;
  live_at?: string | null;
  district: string;
  skills: string[];
  bio: string;
  service_areas: string[];
  working_hours: string;
  completed_jobs: number;
  response_minutes: number;
  portfolio: { id: string; title: string; tone: string }[];
  reviews?: ReviewRow[];
}

export interface ReviewRow {
  id: string;
  author: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface JobRow {
  id: string;
  code: string;
  title: string;
  category: string;
  status: JobStatus;
  customer_id: string;
  customer_name: string;
  technician_id: string;
  district: string | null;
  /**
   * Private: lives in job_addresses (0006). Only present when selected with
   * TECHNICIAN_JOB_SELECT and the database lets the caller read it
   * (assigned technician, signed in, job accepted); otherwise null/absent.
   */
  job_address?: { address: string; lat?: number | null; lng?: number | null } | null;
  scheduled_for: string;
  preferred_time: string | null;
  amount: number | string | null;
  quote: number | string | null;
  cash_received: boolean;
  reject_reason: string | null;
  /** Added by 0004_customer_cancel.sql; absent before that migration. */
  /** "system" = closed automatically because another technician accepted (0007). */
  cancelled_by?: "customer" | "technician" | "system" | null;
  cancelled_at?: string | null;
  distance_km: number | string;
  description: string;
  notes: string | null;
  /** "What did you do?" from the technician's Job done form (0011); absent before that migration. */
  completion_summary?: string | null;
  /** Added by 0012_customer_confirm.sql: why the customer didn't confirm, and when they did. */
  dispute_reason?: string | null;
  confirmed_at?: string | null;
  /** Added by 0026_checkout_discounts.sql: what the customer saved at confirm, and from which promotion/coupon. */
  discount_amount?: number | string | null;
  discount_label?: string | null;
  /** Added by 0030_job_ratings.sql: the customer's stars (1–5) and comment after confirming. */
  customer_rating?: number | null;
  customer_review?: string | null;
  rated_at?: string | null;
  created_at: string;
  technician?: { name: string } | null;
}

/** Postgres numeric comes back as a string; normalise it. */
const num = (v: number | string | null): number | null => (v === null ? null : Number(v));

export function toReview(r: ReviewRow): Review {
  return { id: r.id, author: r.author, rating: r.rating, comment: r.comment, createdAt: r.created_at };
}

/** A live fix older than this falls back to the technician's base pin. */
export const LIVE_LOCATION_FRESH_MS = 10 * 60_000;

/** The live fix, if the technician is working and it's fresh; otherwise null. */
export function liveFix(r: Pick<TechnicianRow, "work_status" | "live_lat" | "live_lng" | "live_at">, now = Date.now()) {
  if (r.work_status !== "online" && r.work_status !== "busy") return null;
  if (r.live_lat == null || r.live_lng == null || !r.live_at) return null;
  if (now - new Date(r.live_at).getTime() > LIVE_LOCATION_FRESH_MS) return null;
  return { location: { lat: r.live_lat, lng: r.live_lng }, at: r.live_at };
}

export function toTechnician(r: TechnicianRow): Technician {
  const live = liveFix(r);
  return {
    id: r.id,
    name: r.name,
    nameKm: r.name_km ?? undefined,
    photoUrl: r.photo_url ?? undefined,
    verified: r.verified,
    categories: r.categories as CategorySlug[],
    rating: Number(r.rating),
    reviewCount: r.review_count,
    yearsExperience: r.years_experience,
    startingPrice: num(r.starting_price),
    workStatus: r.work_status,
    location: live?.location ?? { lat: r.lat, lng: r.lng },
    baseLocation: { lat: r.lat, lng: r.lng },
    liveAt: live?.at,
    district: r.district,
    skills: r.skills,
    bio: r.bio,
    serviceAreas: r.service_areas,
    workingHours: r.working_hours,
    completedJobs: r.completed_jobs,
    responseMinutes: r.response_minutes,
    portfolio: r.portfolio ?? [],
    reviews: (r.reviews ?? []).map(toReview).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

/** Job plus the extra fields the technician board tracks. */
export type JobWithDetails = Job & {
  quote?: number;
  cashReceived?: boolean;
  /** Why the job was declined or cancelled. */
  rejectReason?: string;
  cancelledBy?: "customer" | "technician" | "system";
  cancelledAt?: string;
  /** Full address the customer typed (may be a placeholder, see isPlaceholder). */
  address?: string;
  /** Where the job is on the map (0023), or a GPS-pin address. Private like the address. */
  customerLocation?: LatLng;
  notes?: string;
  preferredTime?: PreferredTime;
  /** What the technician wrote when finishing the job. */
  completionSummary?: string;
  /** Why the customer reported a problem instead of confirming. */
  disputeReason?: string;
  /** When the customer confirmed the job and price. */
  confirmedAt?: string;
  /** Promotion or coupon discount (USD). The customer pays amount − discount; FixNear covers the discount. */
  discount: number;
  /** The promotion title or coupon code that gave the discount. */
  discountLabel?: string;
  /** The customer's rating of the technician for this job (1–5), once they rated it. */
  customerRating?: number;
  customerReview?: string;
  ratedAt?: string;
};

/** The job's map position: stored coordinates (0023), else a GPS-pin address. */
function jobLocation(a: JobRow["job_address"]): LatLng | undefined {
  if (!a) return undefined;
  if (a.lat != null && a.lng != null) return { lat: a.lat, lng: a.lng };
  return parseCoordinates(a.address) ?? undefined;
}

export function toJob(r: JobRow): JobWithDetails {
  return {
    id: r.id,
    code: r.code,
    title: r.title,
    category: r.category as CategorySlug,
    status: r.status,
    customerName: r.customer_name,
    technicianName: r.technician?.name ?? "",
    technicianId: r.technician_id,
    district: r.district ?? (!r.job_address ? "Address kept private" : isPlaceholder("address", r.job_address.address) ? "Location not given" : r.job_address.address),
    scheduledFor: r.scheduled_for,
    createdAt: r.created_at,
    amount: num(r.amount),
    distanceKm: Number(r.distance_km),
    description: r.description,
    quote: num(r.quote) ?? undefined,
    cashReceived: r.cash_received,
    rejectReason: r.reject_reason ?? undefined,
    cancelledBy: r.cancelled_by ?? undefined,
    cancelledAt: r.cancelled_at ?? undefined,
    address: r.job_address?.address ?? undefined,
    customerLocation: jobLocation(r.job_address),
    notes: r.notes ?? undefined,
    preferredTime: (r.preferred_time as PreferredTime | null) ?? undefined,
    completionSummary: r.completion_summary ?? undefined,
    disputeReason: r.dispute_reason ?? undefined,
    confirmedAt: r.confirmed_at ?? undefined,
    discount: Number(r.discount_amount ?? 0),
    discountLabel: r.discount_label ?? undefined,
    customerRating: r.customer_rating ?? undefined,
    customerReview: r.customer_review ?? undefined,
    ratedAt: r.rated_at ?? undefined,
  };
}

/** Column list for job queries, including the technician's name. */
export const JOB_SELECT = "*, technician:technicians(name)";

/** JOB_SELECT plus the private address; the database returns it only once the technician has accepted. */
// (*): includes lat/lng once 0023 is run, and still works before it.
export const TECHNICIAN_JOB_SELECT = `${JOB_SELECT}, job_address:job_addresses(*)`;

/**
 * toJob for the technician app: the exact address is removed on the server
 * until the technician accepts, so it never reaches their browser before that.
 */
export function toTechnicianJob(r: JobRow): JobWithDetails {
  const job = toJob(r);
  if (technicianCanSeeAddress(r.status)) return job;
  return { ...job, address: undefined, customerLocation: undefined, district: r.district ?? ADDRESS_HIDDEN_LABEL };
}
