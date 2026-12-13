import type { JobStatus } from "./types";

/**
 * Job state machine. Every status change — client or server — must pass
 * `canTransition`. The server re-validates; the client uses it only to
 * decide which buttons to show.
 */
export const JOB_TRANSITIONS: Record<JobStatus, JobStatus[]> = {
  pending: ["accepted", "cancelled"],
  accepted: ["on_the_way", "cancelled"],
  on_the_way: ["arrived", "cancelled"],
  arrived: ["working", "cancelled"],
  working: ["awaiting_confirmation", "disputed"],
  awaiting_confirmation: ["completed", "disputed"],
  completed: ["disputed"],
  cancelled: [],
  disputed: ["completed", "cancelled"],
};

export function canTransition(from: JobStatus, to: JobStatus): boolean {
  return JOB_TRANSITIONS[from].includes(to);
}

/**
 * A customer may cancel their own request until the technician arrives.
 * After that only a dispute can close it. The database enforces the same
 * rule in cancel_service_request (supabase/migrations/0004_customer_cancel.sql).
 */
export const CUSTOMER_CANCELLABLE: readonly JobStatus[] = ["pending", "accepted", "on_the_way"];

export function canCustomerCancel(status: JobStatus): boolean {
  return CUSTOMER_CANCELLABLE.includes(status);
}

/** Quick reasons a customer can tap when cancelling (no typing needed). */
export const CUSTOMER_CANCEL_REASONS = [
  { en: "I fixed it myself", km: "ខ្ញុំជួសជុលដោយខ្លួនឯងរួចហើយ" },
  { en: "I found another technician", km: "ខ្ញុំរកបានជាងផ្សេង" },
  { en: "The price is too high", km: "តម្លៃខ្ពស់ពេក" },
  { en: "The technician is taking too long", km: "ជាងយឺតពេក" },
  { en: "I booked by mistake", km: "ខ្ញុំកក់ដោយច្រឡំ" },
  { en: "I need to change the date or time", km: "ខ្ញុំត្រូវប្តូរថ្ងៃ ឬម៉ោង" },
] as const;

/** Quick reasons a customer can tap instead of confirming a finished job. */
export const CUSTOMER_DISPUTE_REASONS = [
  { en: "The price is not what we agreed", km: "តម្លៃមិនដូចដែលបានព្រមព្រៀង" },
  { en: "The problem is not fixed", km: "បញ្ហាមិនទាន់បានដោះស្រាយ" },
  { en: "The work is not finished", km: "ការងារមិនទាន់រួចរាល់" },
  { en: "Something was damaged", km: "មានអ្វីមួយត្រូវបានខូចខាត" },
] as const;

/** Quick reasons a technician can tap when declining a request (no typing needed). */
export const TECHNICIAN_DECLINE_REASONS = [
  { en: "Too far away", km: "ឆ្ងាយពេក" },
  { en: "Busy at that time", km: "រវល់នៅម៉ោងនោះ" },
  { en: "Not my type of work", km: "មិនមែនជាការងារជំនាញខ្ញុំ" },
  { en: "Missing parts or tools", km: "ខ្វះគ្រឿងបន្លាស់ ឬឧបករណ៍" },
  { en: "Not enough details", km: "ព័ត៌មានមិនគ្រប់គ្រាន់" },
] as const;

/** The "happy path" next step a technician performs, if any. */
export function nextTechnicianStep(status: JobStatus): JobStatus | null {
  const order: Partial<Record<JobStatus, JobStatus>> = {
    accepted: "on_the_way",
    on_the_way: "arrived",
    arrived: "working",
    working: "awaiting_confirmation",
  };
  return order[status] ?? null;
}

export const JOB_STATUS_META: Record<
  JobStatus,
  { en: string; km: string; tone: "neutral" | "info" | "progress" | "success" | "warning" | "danger" }
> = {
  pending: { en: "Pending", km: "កំពុងរង់ចាំ", tone: "warning" },
  accepted: { en: "Accepted", km: "បានទទួល", tone: "info" },
  on_the_way: { en: "On the way", km: "កំពុងធ្វើដំណើរ", tone: "progress" },
  arrived: { en: "Arrived", km: "បានមកដល់", tone: "progress" },
  working: { en: "Working", km: "កំពុងធ្វើការ", tone: "progress" },
  awaiting_confirmation: { en: "Awaiting confirmation", km: "រង់ចាំការបញ្ជាក់", tone: "warning" },
  completed: { en: "Completed", km: "បានបញ្ចប់", tone: "success" },
  cancelled: { en: "Cancelled", km: "បានលុបចោល", tone: "neutral" },
  disputed: { en: "Disputed", km: "មានវិវាទ", tone: "danger" },
};

/** Label of the technician's one big "next step" button, by the status it moves to. */
export const TECHNICIAN_ACTION_LABEL: Partial<Record<JobStatus, { en: string; km: string }>> = {
  on_the_way: { en: "I'm on my way", km: "ខ្ញុំកំពុងធ្វើដំណើរ" },
  arrived: { en: "I've arrived", km: "ខ្ញុំបានមកដល់" },
  working: { en: "Start work", km: "ចាប់ផ្តើមធ្វើការ" },
  awaiting_confirmation: { en: "Job done", km: "ការងាររួចរាល់" },
};
