import { z } from "zod";
import { DEFAULT_CATEGORIES } from "@fixnear/core";

const SLUGS = DEFAULT_CATEGORIES.map((c) => c.slug) as [string, ...string[]];

/** Splits "a, b, c" into a clean, de-duplicated list. */
export const toList = (v: string) => [...new Set(v.split(/[,\n]/).map((s) => s.trim()).filter(Boolean))];

/** What a technician may edit on their own profile. The database re-checks every rule (0009). */
export const profileSchema = z.object({
  nameKm: z.string().trim().max(80),
  bio: z.string().trim().max(600),
  district: z.string().trim().min(2).max(60),
  categories: z.array(z.enum(SLUGS)).min(1),
  skills: z.string().refine((v) => toList(v).length <= 15 && toList(v).every((s) => s.length <= 40)),
  serviceAreas: z.string().refine((v) => toList(v).length <= 15 && toList(v).every((s) => s.length <= 40)),
  workingHours: z.string().trim().max(80),
  yearsExperience: z.coerce.number<number>().int().min(0).max(60),
  startingPrice: z.union([z.literal(""), z.coerce.number<number>().positive().max(5000).multipleOf(0.01)]),
});
export type ProfileInput = z.input<typeof profileSchema>;
