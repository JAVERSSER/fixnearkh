import type { VerificationStatus } from "./types";

export const VERIFICATION_META: Record<
  VerificationStatus,
  { label: string; tone: "neutral" | "info" | "progress" | "success" | "warning" | "danger" }
> = {
  draft: { label: "Draft", tone: "neutral" },
  submitted: { label: "Submitted", tone: "info" },
  under_review: { label: "Under review", tone: "progress" },
  more_info_required: { label: "More info required", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  suspended: { label: "Suspended", tone: "danger" },
  expired: { label: "Expired", tone: "neutral" },
};

/** Only approved technicians may switch on work mode or receive jobs. */
export function canReceiveJobs(status: VerificationStatus) {
  return status === "approved";
}

/** Reviewer actions allowed from each status (re-checked server-side). */
export const REVIEW_ACTIONS: Record<VerificationStatus, ("approve" | "reject" | "request_info" | "suspend" | "reactivate")[]> = {
  draft: [],
  submitted: ["approve", "reject", "request_info"],
  under_review: ["approve", "reject", "request_info"],
  more_info_required: ["approve", "reject"],
  approved: ["suspend"],
  rejected: [],
  suspended: ["reactivate"],
  expired: ["request_info"],
};
