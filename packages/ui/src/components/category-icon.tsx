import { Bike, Cctv, Droplets, Laptop, PaintRoller, Snowflake, WashingMachine, Wifi, Wrench, Zap, type LucideIcon } from "lucide-react";
import type { CategorySlug } from "@fixnear/core";

const icons: Record<CategorySlug, LucideIcon> = {
  electrical: Zap,
  plumbing: Droplets,
  "air-conditioning": Snowflake,
  "computer-repair": Laptop,
  networking: Wifi,
  cctv: Cctv,
  "home-appliances": WashingMachine,
  "construction-painting": PaintRoller,
  "motorbike-repair": Bike,
  "general-maintenance": Wrench,
};

export function CategoryIcon({ slug, className }: { slug: CategorySlug; className?: string }) {
  const Icon = icons[slug] ?? Wrench;
  return <Icon className={className} aria-hidden />;
}
