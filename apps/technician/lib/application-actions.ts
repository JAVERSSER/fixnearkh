"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@fixnear/supabase/server";
import { applicationSchema, type ApplicationInput } from "./application-schema";
import { getTechnicianSession } from "./data";

export async function submitApplication(input: ApplicationInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await getTechnicianSession();
  if (session.status === "signed_out") return { ok: false, error: "Please sign in again." };
  if (session.status === "linked") return { ok: false, error: "Your account is already approved." };
  const parsed = applicationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the highlighted fields." };
  const v = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_technician_application", {
    p_full_name: v.fullName,
    p_name_km: v.nameKm,
    p_phone: v.phone,
    p_district: v.district,
    p_categories: v.categories,
    p_years_experience: v.yearsExperience,
    p_bio: v.bio,
    p_lat: v.lat,
    p_lng: v.lng,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/not-linked");
  return { ok: true };
}
