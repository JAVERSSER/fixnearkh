import { z } from "zod";
import { DEFAULT_CATEGORIES } from "@fixnear/core";

const slugs = DEFAULT_CATEGORIES.map((c) => c.slug) as [string, ...string[]];

/**
 * Shared by the request form and the server action.
 * Everything is optional except the address (where the job is): a customer can
 * fill in a location and press "Send request"; the server fills in defaults for
 * the rest (see createServiceRequest) so the technician still sees it.
 */
export const serviceRequestSchema = z.object({
  /** GPS from "Use my location" (0023): kept next to a typed address, private like it. */
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  category: z.enum(slugs, { message: "Choose a service category" }),
  title: z.string().trim().max(80, "Keep it under 80 characters").optional(),
  description: z.string().trim().max(1000, "Keep it under 1000 characters").optional(),
  /** Typed address. Optional when a GPS location is attached. */
  address: z.string().trim().max(300),
  date: z.string().optional(),
  time: z.enum(["morning", "afternoon", "evening", "asap"]),
  notes: z.string().max(500).optional(),
  /** The customer is also sending photos or a voice note in chat. */
  mediaInChat: z.boolean().optional(),
}).refine((v) => v.address.length >= 3 || (v.lat != null && v.lng != null), {
  path: ["address"],
  message: "Tell us where: use your location or type an address",
});

export type ServiceRequestInput = z.infer<typeof serviceRequestSchema>;
