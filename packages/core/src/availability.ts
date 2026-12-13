import type { VerificationStatus, WorkStatus } from "./types";
import { canReceiveJobs } from "./verification";

/** Location older than this hides a technician from "available now" results. */
export const STALE_LOCATION_MINUTES = 10;

export function isLocationStale(lastUpdate: number | null, now: number, thresholdMin = STALE_LOCATION_MINUTES) {
  return lastUpdate === null || now - lastUpdate > thresholdMin * 60_000;
}

export const WORK_STATUS_META: Record<WorkStatus, { label: string; labelKm: string; description: string; descriptionKm: string; discoverable: boolean; receivesRequests: boolean }> = {
  online: { label: "Online", labelKm: "ទំនេរ", description: "Customers nearby can find you and send requests.", descriptionKm: "អតិថិជននៅជិតអាចរកឃើញ និងផ្ញើសំណើមកអ្នក។", discoverable: true, receivesRequests: true },
  busy: { label: "Busy", labelKm: "រវល់", description: "Visible on the map as busy. New requests are paused.", descriptionKm: "បង្ហាញលើផែនទីថារវល់។ សំណើថ្មីត្រូវបានផ្អាក។", discoverable: true, receivesRequests: false },
  away: { label: "Away", labelKm: "មិននៅ", description: "Hidden from “available now”. Back soon.", descriptionKm: "លាក់ពីបញ្ជី “ទំនេរឥឡូវ”។ នឹងត្រឡប់មកវិញឆាប់ៗ។", discoverable: false, receivesRequests: false },
  offline: { label: "Offline", labelKm: "បិទ", description: "Hidden from discovery. Your existing jobs stay open.", descriptionKm: "លាក់ពីការស្វែងរក។ ការងារដែលមានស្រាប់នៅតែបើក។", discoverable: false, receivesRequests: false },
};

/** Server enforces the same rule before accepting a status change. */
export function canGoOnline(verification: VerificationStatus) {
  return canReceiveJobs(verification);
}
