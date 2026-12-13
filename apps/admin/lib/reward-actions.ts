"use server";

import { revalidatePath } from "next/cache";
import { REWARD_TOP_N_MAX, REWARD_TOP_N_MIN } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";
import type { ActionResult } from "./admin-actions";
import { requirePermission } from "./data";

/**
 * How many top technicians get a reward, from this month on (0032_reward_top_n.sql).
 * Finished months keep their number. The database re-checks the permission.
 */
export async function setRewardTopN(topN: number): Promise<ActionResult> {
  await requirePermission("settings.manage");
  if (!Number.isInteger(topN) || topN < REWARD_TOP_N_MIN || topN > REWARD_TOP_N_MAX) {
    return { ok: false, error: `Choose between ${REWARD_TOP_N_MIN} and ${REWARD_TOP_N_MAX} technicians.` };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_reward_top_n", { p_top_n: topN });
  if (error) {
    if (error.code === "PGRST202") return { ok: false, error: "Run supabase/migrations/0032_reward_top_n.sql first." };
    return { ok: false, error: error.message };
  }
  revalidatePath("/top-technicians");
  return { ok: true, message: `The top ${topN} technician${topN === 1 ? "" : "s"} will get a reward this month.` };
}
