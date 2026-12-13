import type { JobStatus } from "./types";
/**
 * Every field of a customer's request is optional. When one is left blank the
 * server stores these placeholders (the jobs table needs a value), and the
 * technician app shows them as "Not given".
 */
export const REQUEST_PLACEHOLDER = {
  description: "No details given. Please contact the customer.",
  address: "Not given. Please contact the customer.",
} as const;

export type PreferredTime = "asap" | "morning" | "afternoon" | "evening";

export const PREFERRED_TIME_LABEL: Record<PreferredTime, { en: string; km: string }> = {
  asap: { en: "As soon as possible", km: "ឆាប់តាមដែលអាចធ្វើបាន" },
  morning: { en: "Morning · 8–12", km: "ពេលព្រឹក · ៨–១២" },
  afternoon: { en: "Afternoon · 12–5", km: "ពេលរសៀល · ១២–៥" },
  evening: { en: "Evening · 5–8", km: "ពេលល្ងាច · ៥–៨" },
};

/** "11.55621, 104.92820": a GPS pin from "Use my location" instead of a typed address. */
const COORDS = /^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/;
export function parseCoordinates(address: string | null | undefined) {
  const m = address?.match(COORDS);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
}

/** True when the customer left the field blank (the value is the server's placeholder). */
export function isPlaceholder(field: keyof typeof REQUEST_PLACEHOLDER, value: string | null | undefined) {
  return !value?.trim() || value.trim() === REQUEST_PLACEHOLDER[field];
}

/** Statuses in which the technician has accepted the job and may see the exact address. */
const ADDRESS_VISIBLE: readonly JobStatus[] = ["accepted", "on_the_way", "arrived", "working", "awaiting_confirmation", "completed", "disputed"];

export function technicianCanSeeAddress(status: JobStatus) {
  return ADDRESS_VISIBLE.includes(status);
}

/** Shown in place of the location until the technician accepts. */
export const ADDRESS_HIDDEN_LABEL = "Address after you accept";
