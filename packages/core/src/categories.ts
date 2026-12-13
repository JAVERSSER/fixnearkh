import type { CategorySlug } from "./types";

/**
 * Default category catalogue. In production these rows live in the
 * `service_categories` table and are editable by admins; this list is the
 * seed and the fallback used by design previews.
 * `icon` is a lucide-react icon name resolved by the UI package.
 */
export const DEFAULT_CATEGORIES: {
  slug: CategorySlug;
  en: string;
  km: string;
  icon: string;
}[] = [
  { slug: "electrical", en: "Electrical", km: "អគ្គិសនី", icon: "Zap" },
  { slug: "plumbing", en: "Plumbing", km: "បំពង់ទឹក", icon: "Droplets" },
  { slug: "air-conditioning", en: "Air conditioning", km: "ម៉ាស៊ីនត្រជាក់", icon: "Snowflake" },
  { slug: "computer-repair", en: "Computer & laptop", km: "កុំព្យូទ័រ", icon: "Laptop" },
  { slug: "networking", en: "Networking & Wi-Fi", km: "បណ្ដាញ និង Wi-Fi", icon: "Wifi" },
  { slug: "cctv", en: "CCTV", km: "កាមេរ៉ាសុវត្ថិភាព", icon: "Cctv" },
  { slug: "home-appliances", en: "Home appliances", km: "គ្រឿងប្រើប្រាស់ក្នុងផ្ទះ", icon: "WashingMachine" },
  { slug: "construction-painting", en: "Construction & painting", km: "សំណង់ និងលាបថ្នាំ", icon: "PaintRoller" },
  { slug: "motorbike-repair", en: "Motorbike repair", km: "ជួសជុលម៉ូតូ", icon: "Bike" },
  { slug: "general-maintenance", en: "General maintenance", km: "ថែទាំទូទៅ", icon: "Wrench" },
];

export function getCategory(slug: CategorySlug) {
  return DEFAULT_CATEGORIES.find((c) => c.slug === slug)!;
}
