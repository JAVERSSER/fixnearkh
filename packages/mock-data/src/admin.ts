import type { VerificationApplication } from "@fixnear/core";

export const MOCK_ADMIN_STATS = {
  totalCustomers: 18342,
  totalTechnicians: 1294,
  approvedTechnicians: 1047,
  pendingVerification: 63,
  onlineTechnicians: 412,
  activeJobs: 286,
  completedJobs: 24915,
  cancelledJobs: 1408,
  disputedJobs: 17,
  transactionValue: 612480,
  platformCommission: 61248,
  outstandingCommission: 7920,
};

export const MOCK_ADMIN_TREND = [
  { month: "Jun", jobs: 2810, value: 61200 }, { month: "Jul", jobs: 3120, value: 68900 },
  { month: "Aug", jobs: 3390, value: 74300 }, { month: "Sep", jobs: 3710, value: 81500 },
  { month: "Oct", jobs: 4180, value: 92600 }, { month: "Nov", jobs: 4525, value: 101800 },
];

export const MOCK_JOBS_BY_CATEGORY = [
  { category: "Electrical", jobs: 1120 }, { category: "AC", jobs: 980 },
  { category: "Plumbing", jobs: 760 }, { category: "Computer", jobs: 540 },
  { category: "Appliances", jobs: 430 }, { category: "Other", jobs: 695 },
];

const docs = (id: string, extra = false) => [
  { id: `${id}-d1`, requirement: "National ID (front)", fileName: "national-id-front.jpg", kind: "image" as const, status: "pending" as const, uploadedAt: "2026-11-23T10:00:00+07:00", expiresAt: "2031-04-12" },
  { id: `${id}-d2`, requirement: "National ID (back)", fileName: "national-id-back.jpg", kind: "image" as const, status: "pending" as const, uploadedAt: "2026-11-23T10:01:00+07:00" },
  { id: `${id}-d3`, requirement: "Residence / family book", fileName: "family-book.pdf", kind: "pdf" as const, status: "pending" as const, uploadedAt: "2026-11-23T10:03:00+07:00" },
  ...(extra ? [{ id: `${id}-d4`, requirement: "Technical certificate", fileName: "electrical-cert.pdf", kind: "pdf" as const, status: "pending" as const, uploadedAt: "2026-11-23T10:05:00+07:00", expiresAt: "2028-01-01" }] : []),
];

export const MOCK_VERIFICATION_QUEUE: VerificationApplication[] = [
  { id: "v1", technicianName: "Nhem Visal", phone: "+855 12 345 678", district: "Sen Sok", categories: ["electrical"], yearsExperience: 6, status: "submitted", submittedAt: "2026-11-24T09:12:00+07:00", skills: ["Wiring", "Solar inverters", "Breaker panels"], documents: docs("v1", true) },
  { id: "v2", technicianName: "Ros Sambath", phone: "+855 17 222 901", district: "Mean Chey", categories: ["plumbing", "general-maintenance"], yearsExperience: 9, status: "under_review", submittedAt: "2026-11-23T16:40:00+07:00", skills: ["Pumps", "Pipe repair"], documents: docs("v2") },
  { id: "v3", technicianName: "Chea Rotha", phone: "+855 96 880 120", district: "Toul Kork", categories: ["cctv", "networking"], yearsExperience: 4, status: "more_info_required", submittedAt: "2026-11-22T11:05:00+07:00", skills: ["CCTV", "Fibre"], documents: docs("v3", true), notes: "Certificate photo is blurry — asked for a re-upload." },
  { id: "v4", technicianName: "Pich Sreyleak", phone: "+855 88 431 007", district: "Chbar Ampov", categories: ["home-appliances"], yearsExperience: 5, status: "submitted", submittedAt: "2026-11-22T08:30:00+07:00", skills: ["Washing machines", "Fridges"], documents: docs("v4") },
  { id: "v5", technicianName: "Yim Sovann", phone: "+855 70 555 314", district: "Russey Keo", categories: ["motorbike-repair"], yearsExperience: 12, status: "submitted", submittedAt: "2026-11-21T14:22:00+07:00", skills: ["Engines", "Electrical"], documents: docs("v5") },
];

/** Mirrors rows in `verification_requirements` (admin-configurable). */
export const MOCK_REQUIREMENTS = [
  { id: "req-id-front", name: "National ID (front)", rule: "required" as const, categories: "all" as const },
  { id: "req-id-back", name: "National ID (back)", rule: "required" as const, categories: "all" as const },
  { id: "req-family", name: "Residence / family book", rule: "conditional" as const, categories: "all" as const, note: "Required if ID address differs from current address" },
  { id: "req-cert", name: "Technical certificate", rule: "conditional" as const, categories: ["electrical", "cctv"] as const, note: "Electrical and CCTV only" },
];
