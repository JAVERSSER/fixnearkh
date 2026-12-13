import { DEFAULT_REWARD_TOP_N, REWARD_MIN_RATINGS, toLeaderboardEntry, type LeaderboardEntry, type LeaderboardRow } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";
import { requirePermission } from "./data";

export type CustomerRating = {
  id: string;
  code: string;
  technician: string;
  customer: string;
  rating: number;
  review: string | null;
  ratedAt: string;
};

/** Phnom Penh month "YYYY-MM" → [start, end) as ISO instants. */
function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { from: new Date(`${month}-01T00:00:00+07:00`).toISOString(), to: new Date(`${next}-01T00:00:00+07:00`).toISOString() };
}

/**
 * The month's ranking by customer stars and every rating given that month
 * (0030_job_ratings.sql). `ready: false` until that migration is run.
 */
export async function getRatingsMonth(month: string): Promise<{ ready: boolean; topN: number; topNSaved: boolean; leaderboard: LeaderboardEntry[]; ratings: CustomerRating[] }> {
  await requirePermission("analytics.view");
  const supabase = await createClient();
  const { from, to } = monthBounds(month);
  const [top, board, jobs] = await Promise.all([
    supabase.rpc("reward_top_n", { p_month: `${month}-01` }),
    supabase.rpc("top_rated_technicians", { p_month: `${month}-01`, p_min_ratings: REWARD_MIN_RATINGS, p_limit: 200 }),
    supabase
      .from("jobs")
      .select("id, code, customer_name, customer_rating, customer_review, rated_at, status, technician:technicians(name)")
      .not("customer_rating", "is", null)
      .gte("rated_at", from)
      .lt("rated_at", to)
      .order("rated_at", { ascending: false }),
  ]);
  // reward_top_n missing (0031 not run): the default, and the setting can't be saved yet.
  const topN = top.error ? DEFAULT_REWARD_TOP_N : Number(top.data);
  const topNSaved = !top.error;
  if (board.error?.code === "PGRST202" || jobs.error?.code === "42703") return { ready: false, topN, topNSaved, leaderboard: [], ratings: [] };
  if (board.error) throw new Error(`Supabase: could not load the ranking — ${board.error.message}`);
  if (jobs.error) throw new Error(`Supabase: could not load ratings — ${jobs.error.message}`);

  type JobRating = { id: string; code: string; customer_name: string; customer_rating: number; customer_review: string | null; rated_at: string; status: string; technician: { name: string } | null };
  return {
    ready: true,
    topN,
    topNSaved,
    leaderboard: (board.data as LeaderboardRow[]).map(toLeaderboardEntry),
    // A completed job disputed later doesn't count in the ranking, so leave it out here too.
    ratings: (jobs.data as unknown as JobRating[]).filter((j) => j.status === "completed").map((j) => ({
      id: j.id,
      code: j.code,
      technician: j.technician?.name ?? "—",
      customer: j.customer_name,
      rating: j.customer_rating,
      review: j.customer_review,
      ratedAt: j.rated_at,
    })),
  };
}

/** How many technicians get a reward in `month` ("YYYY-MM"), or null before 0032 is run. */
export async function getRewardTopN(month: string): Promise<number | null> {
  await requirePermission("analytics.view");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reward_top_n", { p_month: `${month}-01` });
  return error ? null : Number(data);
}
