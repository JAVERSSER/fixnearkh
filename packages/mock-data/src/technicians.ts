import type { Technician } from "@fixnear/core";

/** Preview customer location: Independence Monument, Phnom Penh. */
export const MOCK_CUSTOMER_LOCATION = { lat: 11.5564, lng: 104.9282 };

const reviews = (seed: number) => [
  { id: `r${seed}a`, author: "Sopheap K.", rating: 5, comment: "Arrived on time and explained the problem clearly. Fair price.", createdAt: "2026-11-12T09:20:00+07:00" },
  { id: `r${seed}b`, author: "Dara M.", rating: 4, comment: "Good work, cleaned up after the job. Would hire again.", createdAt: "2026-10-28T15:05:00+07:00" },
  { id: `r${seed}c`, author: "Chenda L.", rating: 5, comment: "Very professional and quick to reply on chat.", createdAt: "2026-10-03T11:40:00+07:00" },
];

const portfolio = (seed: number) => [
  { id: `p${seed}1`, title: "Panel rewiring", tone: "#cfe9db" },
  { id: `p${seed}2`, title: "Shop installation", tone: "#e3ece7" },
  { id: `p${seed}3`, title: "Before / after", tone: "#b9f3d0" },
  { id: `p${seed}4`, title: "Maintenance visit", tone: "#dfe8f0" },
];

const base = {
  serviceAreas: ["Chamkar Mon", "Daun Penh", "Boeng Keng Kang"],
  workingHours: "Mon–Sat · 07:30–18:00",
};

export const MOCK_TECHNICIANS: Technician[] = [
  { ...base, id: "t1", name: "Sok Dara", nameKm: "សុខ ដារ៉ា", verified: true, categories: ["electrical", "general-maintenance"], rating: 4.9, reviewCount: 214, yearsExperience: 9, startingPrice: 8, workStatus: "online", location: { lat: 11.5612, lng: 104.9234 }, district: "Daun Penh", skills: ["Breaker panels", "Rewiring", "Lighting", "Inverters"], bio: "Licensed electrician serving central Phnom Penh. I handle home and small-shop wiring, breaker upgrades and fault finding. I bring my own tools and give a clear quote before starting.", completedJobs: 612, responseMinutes: 4, portfolio: portfolio(1), reviews: reviews(1) },
  { ...base, id: "t2", name: "Chan Vibol", nameKm: "ចាន់ វិបុល", verified: true, categories: ["air-conditioning", "home-appliances"], rating: 4.8, reviewCount: 168, yearsExperience: 7, startingPrice: 12, workStatus: "online", location: { lat: 11.5498, lng: 104.9311 }, district: "Chamkar Mon", skills: ["AC cleaning", "Gas refill", "Inverter AC", "Fridge repair"], bio: "AC and appliance technician. Split and inverter units, gas refill, deep cleaning and fridge repair. Same-day visits in Chamkar Mon and BKK.", completedJobs: 455, responseMinutes: 6, portfolio: portfolio(2), reviews: reviews(2) },
  { ...base, id: "t3", name: "Heng Sopheak", nameKm: "ហេង សុភ័ក្ត្រ", verified: true, categories: ["computer-repair", "networking"], rating: 4.7, reviewCount: 96, yearsExperience: 5, startingPrice: 10, workStatus: "busy", location: { lat: 11.5681, lng: 104.9105 }, district: "Toul Kork", skills: ["Laptop repair", "Windows / macOS", "Data recovery", "Router setup"], bio: "Laptop and desktop repair, OS installs, data recovery and small-office network setup.", completedJobs: 238, responseMinutes: 9, portfolio: portfolio(3), reviews: reviews(3) },
  { ...base, id: "t4", name: "Kim Rithy", nameKm: "គីម រិទ្ធី", verified: true, categories: ["plumbing"], rating: 4.6, reviewCount: 131, yearsExperience: 11, startingPrice: 7, workStatus: "online", location: { lat: 11.5452, lng: 104.9198 }, district: "Boeng Keng Kang", skills: ["Leak repair", "Water pumps", "Water heaters", "Drain cleaning"], bio: "Plumber with 11 years' experience. Pumps, water heaters, leaks and blocked drains.", completedJobs: 520, responseMinutes: 7, portfolio: portfolio(4), reviews: reviews(4) },
  { ...base, id: "t5", name: "Lim Sreypov", nameKm: "លឹម ស្រីពៅ", verified: true, categories: ["cctv", "networking"], rating: 4.9, reviewCount: 74, yearsExperience: 6, startingPrice: 15, workStatus: "online", location: { lat: 11.5723, lng: 104.9357 }, district: "Daun Penh", skills: ["CCTV install", "NVR / DVR", "Remote viewing", "Mesh Wi-Fi"], bio: "CCTV and Wi-Fi installer for homes, shops and small offices. Remote viewing setup on your phone included.", completedJobs: 187, responseMinutes: 5, portfolio: portfolio(5), reviews: reviews(5) },
  { ...base, id: "t6", name: "Meas Vanna", nameKm: "មាស វណ្ណា", verified: false, categories: ["motorbike-repair"], rating: 4.5, reviewCount: 52, yearsExperience: 4, startingPrice: 3, workStatus: "away", location: { lat: 11.5389, lng: 104.9402 }, district: "Chamkar Mon", skills: ["Engine service", "Flat tyre", "Battery", "Brakes"], bio: "Mobile motorbike mechanic — I come to you for flat tyres, batteries and basic servicing.", completedJobs: 140, responseMinutes: 12, portfolio: portfolio(6), reviews: reviews(6) },
  { ...base, id: "t7", name: "Phan Sokha", nameKm: "ផាន់ សុខា", verified: true, categories: ["construction-painting", "general-maintenance"], rating: 4.7, reviewCount: 88, yearsExperience: 13, startingPrice: null, workStatus: "online", location: { lat: 11.5531, lng: 104.9073 }, district: "7 Makara", skills: ["Interior painting", "Tiling", "Ceiling repair", "Waterproofing"], bio: "Painting, tiling and small renovation work. Free inspection and written quotation.", completedJobs: 302, responseMinutes: 15, portfolio: portfolio(7), reviews: reviews(7) },
  { ...base, id: "t8", name: "Touch Bunthoeun", nameKm: "ទូច ប៊ុនធឿន", verified: true, categories: ["electrical", "air-conditioning"], rating: 4.4, reviewCount: 39, yearsExperience: 3, startingPrice: 6, workStatus: "online", location: { lat: 11.5804, lng: 104.9188 }, district: "Russey Keo", skills: ["Fans & lights", "Sockets", "AC cleaning"], bio: "Electrical and AC cleaning for homes in the north of the city.", completedJobs: 96, responseMinutes: 8, portfolio: portfolio(8), reviews: reviews(8) },
  { ...base, id: "t9", name: "Ouk Chenda", nameKm: "អ៊ុក ចិន្តា", verified: true, categories: ["home-appliances"], rating: 4.8, reviewCount: 61, yearsExperience: 8, startingPrice: 9, workStatus: "offline", location: { lat: 11.5354, lng: 104.9251 }, district: "Chamkar Mon", skills: ["Washing machines", "Microwaves", "Rice cookers", "TV repair"], bio: "Appliance repair specialist — washing machines, TVs and kitchen appliances.", completedJobs: 210, responseMinutes: 10, portfolio: portfolio(9), reviews: reviews(9) },
  { ...base, id: "t10", name: "Seng Pisey", nameKm: "សេង ពិសី", verified: true, categories: ["plumbing", "general-maintenance"], rating: 4.6, reviewCount: 47, yearsExperience: 6, startingPrice: 6, workStatus: "online", location: { lat: 11.5627, lng: 104.9420 }, district: "Daun Penh", skills: ["Taps & toilets", "Pipe repair", "Door locks"], bio: "General handyman and plumber for apartments along the riverside.", completedJobs: 133, responseMinutes: 6, portfolio: portfolio(10), reviews: reviews(10) },
];

export function getMockTechnician(id: string) {
  return MOCK_TECHNICIANS.find((t) => t.id === id);
}
