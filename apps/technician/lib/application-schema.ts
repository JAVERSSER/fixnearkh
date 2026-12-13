import { z } from "zod";
import { DEFAULT_CATEGORIES } from "@fixnear/core";

const SLUGS = DEFAULT_CATEGORIES.map((c) => c.slug) as [string, ...string[]];

/** What a new technician sends FixNear. The database checks it again (0017). */
export const applicationSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  nameKm: z.string().trim().max(80),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{6,20}$/),
  district: z.string().trim().min(2).max(60),
  categories: z.array(z.enum(SLUGS)).min(1).max(10),
  yearsExperience: z.coerce.number<number>().int().min(0).max(60),
  bio: z.string().trim().max(600),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
});
export type ApplicationInput = z.input<typeof applicationSchema>;
