"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@fixnear/supabase/server";
import { getTechnicianSession } from "./data";
import { profileSchema, toList, type ProfileInput } from "./profile-schema";

export type SaveResult = { ok: true } | { ok: false; error: string };

/** Saves the signed-in technician's own profile through update_my_technician_profile (0009). */
export async function saveProfile(input: ProfileInput): Promise<SaveResult> {
  const session = await getTechnicianSession();
  if (session.status !== "linked") return { ok: false, error: "Please sign in with your technician account." };
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the highlighted fields." };
  const v = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_my_technician_profile", {
    p_name_km: v.nameKm,
    p_bio: v.bio,
    p_district: v.district,
    p_categories: v.categories,
    p_skills: toList(v.skills),
    p_service_areas: toList(v.serviceAreas),
    p_working_hours: v.workingHours,
    p_years_experience: v.yearsExperience,
    p_starting_price: v.startingPrice === "" ? null : v.startingPrice,
  });
  if (error) {
    if (error.code === "PGRST202") return { ok: false, error: "Profile editing isn't set up yet: run supabase/migrations/0009_technician_profile.sql in Supabase." };
    return { ok: false, error: error.message };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Moves the signed-in technician's pin on the customer map (update_my_location, 0018). */
export async function saveLocation(lat: number, lng: number): Promise<SaveResult> {
  const session = await getTechnicianSession();
  if (session.status !== "linked") return { ok: false, error: "Please sign in with your technician account." };
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 9.5 || lat > 15 || lng < 102 || lng > 108) {
    return { ok: false, error: "Choose a place in Cambodia." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_my_location", { p_lat: lat, p_lng: lng });
  if (error) {
    if (/update_my_location/.test(error.message)) return { ok: false, error: "Run supabase/migrations/0018_technician_location.sql first." };
    return { ok: false, error: error.message };
  }
  revalidatePath("/profile");
  return { ok: true };
}
