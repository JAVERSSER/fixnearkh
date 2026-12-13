import { DEFAULT_CATEGORIES, haversineKm, type CategorySlug, type LatLng, type Technician } from "@fixnear/core";

/**
 * Client-side discovery filters for the design preview.
 * In production the radius/category part runs in Postgres
 * (PostGIS ST_DWithin on technician_locations, with stale-location cut-off),
 * and only display-level refinements happen here.
 */
export type DiscoveryFilters = {
  query: string;
  category: CategorySlug | "all";
  radiusKm: number;
  minRating: number;
  maxPrice: number | null;
  availableOnly: boolean;
  verifiedOnly: boolean;
  sort: "distance" | "rating";
};

export const DEFAULT_FILTERS: DiscoveryFilters = {
  query: "",
  category: "all",
  radiusKm: 5,
  minRating: 0,
  maxPrice: null,
  availableOnly: false,
  verifiedOnly: false,
  sort: "distance",
};

export const RADIUS_OPTIONS = [2, 5, 10, 20] as const;

export type RankedTechnician = { technician: Technician; distanceKm: number };

export function discover(list: Technician[], origin: LatLng, f: DiscoveryFilters): RankedTechnician[] {
  const q = f.query.trim().toLowerCase();
  return list
    .map((technician) => ({ technician, distanceKm: haversineKm(origin, technician.location) }))
    .filter(({ technician: t, distanceKm }) => {
      if (distanceKm > f.radiusKm) return false;
      if (f.category !== "all" && !t.categories.includes(f.category)) return false;
      if (t.rating < f.minRating) return false;
      if (f.maxPrice !== null && (t.startingPrice === null || t.startingPrice > f.maxPrice)) return false;
      if (f.availableOnly && t.workStatus !== "online") return false;
      if (f.verifiedOnly && !t.verified) return false;
      if (q) {
        const cats = t.categories.flatMap((c) => {
          const meta = DEFAULT_CATEGORIES.find((d) => d.slug === c)!;
          return [meta.en, meta.km];
        });
        const hay = [t.name, t.nameKm ?? "", ...t.skills, ...cats].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      // Available technicians always rank first.
      const av = Number(b.technician.workStatus === "online") - Number(a.technician.workStatus === "online");
      if (av) return av;
      return f.sort === "rating" ? b.technician.rating - a.technician.rating : a.distanceKm - b.distanceKm;
    });
}

export function activeFilterCount(f: DiscoveryFilters) {
  return [f.minRating > 0, f.maxPrice !== null, f.availableOnly, f.verifiedOnly, f.radiusKm !== DEFAULT_FILTERS.radiusKm].filter(Boolean).length;
}
