/**
 * Customer ratings and the monthly "top technicians" reward ranking
 * (supabase/migrations/0030_job_ratings.sql → top_rated_technicians).
 */

/**
 * How many technicians FixNear rewards each month until an admin changes it
 * (Top technicians page → reward_settings, 0032_reward_top_n.sql).
 */
export const DEFAULT_REWARD_TOP_N = 3;
export const REWARD_TOP_N_MIN = 1;
export const REWARD_TOP_N_MAX = 50;
/** Quick picks on the admin page. */
export const REWARD_TOP_N_PRESETS = [3, 5, 10] as const;
/** Ratings a technician needs in the month to be ranked, so one lucky 5★ can't win. */
export const REWARD_MIN_RATINGS = 3;
export const RATING_COMMENT_MAX = 500;

/** Row returned by top_rated_technicians(). */
export interface LeaderboardRow {
  rank: number | null;
  technician_id: string;
  name: string;
  photo_url: string | null;
  district: string;
  ratings: number;
  avg_rating: number | string;
  five_stars: number;
  eligible: boolean;
}

export interface LeaderboardEntry {
  /** 1-based among eligible technicians; null when they have too few ratings this month. */
  rank: number | null;
  technicianId: string;
  name: string;
  photoUrl?: string;
  district: string;
  ratings: number;
  avgRating: number;
  fiveStars: number;
  eligible: boolean;
}

export function toLeaderboardEntry(r: LeaderboardRow): LeaderboardEntry {
  return {
    rank: r.rank,
    technicianId: r.technician_id,
    name: r.name,
    photoUrl: r.photo_url ?? undefined,
    district: r.district,
    ratings: r.ratings,
    avgRating: Number(r.avg_rating),
    fiveStars: r.five_stars,
    eligible: r.eligible,
  };
}

/** "2026-12" for the current month in Phnom Penh. */
export function currentMonthKey(now = new Date()) {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Phnom_Penh" }).slice(0, 7);
}

/** A "YYYY-MM" from ?month=, if valid and not in the future; else the current month. */
export function parseMonthKey(v: string | string[] | undefined, now = new Date()) {
  const key = Array.isArray(v) ? v[0] : v;
  const current = currentMonthKey(now);
  return key && /^\d{4}-(0[1-9]|1[0-2])$/.test(key) && key <= current ? key : current;
}

/** The `count` months up to and including `key`, newest first. */
export function recentMonthKeys(key: string, count: number) {
  const [y, m] = key.split("-").map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return d.toISOString().slice(0, 7);
  });
}

export function monthLabel(key: string, locale: "en" | "km" = "en") {
  return new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}-01T00:00:00Z`));
}

/** The month after `key`, e.g. "2026-12" → "2027-01". */
export function nextMonthKey(key: string) {
  const [y, m] = key.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
}
