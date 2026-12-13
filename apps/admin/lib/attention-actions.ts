"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@fixnear/supabase/server";
import type { ActionResult } from "./admin-actions";
import { requirePermission } from "./data";

type Input = { itemId: string; label: string; fingerprint?: string; note?: string };

/** Who may act on which items is checked again in set_attention_action (0024). */
async function save(action: "snoozed" | "handled" | "cleared", i: Input, until?: Date): Promise<ActionResult> {
  await requirePermission("dashboard.view");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_attention_action", {
    p_item_id: i.itemId,
    p_action: action,
    p_until: until?.toISOString() ?? null,
    p_fingerprint: i.fingerprint ?? null,
    p_note: i.note ?? null,
    p_label: i.label,
  });
  if (error) {
    if (error.code === "PGRST202") return { ok: false, error: "Run supabase/migrations/0024_attention_actions.sql in Supabase first." };
    return { ok: false, error: error.message };
  }
  revalidatePath("/attention");
  revalidatePath("/audit-logs");
  return { ok: true, message: "" };
}

export async function snoozeAttention(i: Input, hours: number): Promise<ActionResult> {
  if (!(hours > 0 && hours <= 24 * 30)) return { ok: false, error: "Snooze for up to 30 days." };
  const r = await save("snoozed", i, new Date(Date.now() + hours * 3_600_000));
  return r.ok ? { ok: true, message: `Hidden for ${hours < 24 ? `${hours}h` : `${hours / 24} day${hours === 24 ? "" : "s"}`}. It comes back if it's still a problem then.` } : r;
}

export async function markAttentionHandled(i: Input): Promise<ActionResult> {
  const r = await save("handled", i);
  return r.ok ? { ok: true, message: "Hidden until the situation changes. If it goes wrong again, it comes back." } : r;
}

export async function restoreAttention(i: Input): Promise<ActionResult> {
  const r = await save("cleared", i);
  return r.ok ? { ok: true, message: "Back on the list." } : r;
}
