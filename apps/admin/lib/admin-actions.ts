"use server";

import { revalidatePath } from "next/cache";
import { ROLE_PERMISSIONS, type AdminRole } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";
import { requirePermission } from "./data";

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

const isRole = (v: string): v is AdminRole => v in ROLE_PERMISSIONS;

/** Adds an admin, or changes an existing admin's role. Checked again and audit-logged in the database. */
export async function setAdminRole(email: string, role: string): Promise<ActionResult> {
  await requirePermission("admins.manage");
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return { ok: false, error: "Enter a valid email." };
  if (!isRole(role)) return { ok: false, error: "Choose a role." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_admin_role", { p_email: clean, p_role: role });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admins");
  revalidatePath("/audit-logs");
  return { ok: true, message: `${clean} is now ${role.replace(/_/g, " ")}.` };
}

export async function removeAdmin(userId: string): Promise<ActionResult> {
  await requirePermission("admins.manage");
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_admin", { p_user_id: userId });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admins");
  revalidatePath("/audit-logs");
  return { ok: true, message: "Access removed." };
}
