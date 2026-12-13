"use server";

import { revalidatePath } from "next/cache";
import { REWARD_TOP_N_MAX, REWARD_TOP_N_MIN, currentMonthKey, monthLabel, nextMonthKey } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";
import type { ActionResult } from "./admin-actions";
import { requirePermission } from "./data";

/**
 * How many top technicians get a reward in `month` ("YYYY-MM"): this month,
 * or next month in advance (0032 + 0033). Finished months keep their number.
 * The database re-checks the permission and the month.
 */
export async function setRewardTopN(topN: number, month: string): Promise<ActionResult> {
  await requirePermission("settings.manage");
  const thisMonth = currentMonthKey();
  if (month !== thisMonth && month !== nextMonthKey(thisMonth)) return { ok: false, error: "You can only change this month or next month." };
  if (!Number.isInteger(topN) || topN < REWARD_TOP_N_MIN || topN > REWARD_TOP_N_MAX) {
    return { ok: false, error: `Choose between ${REWARD_TOP_N_MIN} and ${REWARD_TOP_N_MAX} technicians.` };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_reward_top_n", { p_top_n: topN, p_month: `${month}-01` });
  if (error) {
    // 0033 not run yet: only this month can be saved, with the old function.
    if (error.code === "PGRST202") return { ok: false, error: "Run supabase/migrations/0033_reward_top_n_next_month.sql first." };
    return { ok: false, error: error.message };
  }
  revalidatePath("/top-technicians");
  return { ok: true, message: `${monthLabel(month)}: the top ${topN} technician${topN === 1 ? "" : "s"} will get a reward.` };
}
