import type { Job } from "@fixnear/core";

export const MOCK_JOBS: Job[] = [
  { id: "j1", code: "FN-24081", title: "Breaker keeps tripping in kitchen", category: "electrical", status: "pending", customerName: "Sopheap Keo", technicianName: "Sok Dara", technicianId: "t1", district: "Chamkar Mon", scheduledFor: "2026-11-25T09:00:00+07:00", createdAt: "2026-11-24T20:12:00+07:00", amount: null, distanceKm: 1.2, description: "Main breaker trips whenever the rice cooker and kettle are on together. Started yesterday." },
  { id: "j2", code: "FN-24079", title: "Install 3 ceiling lights", category: "electrical", status: "pending", customerName: "Rathana Chea", technicianName: "Sok Dara", technicianId: "t1", district: "Daun Penh", scheduledFor: "2026-11-25T14:00:00+07:00", createdAt: "2026-11-24T18:40:00+07:00", amount: null, distanceKm: 0.6, description: "New apartment, lights already bought. Need them installed in living room." },
  { id: "j3", code: "FN-24072", title: "No power on second floor", category: "electrical", status: "on_the_way", customerName: "Visal Nhem", technicianName: "Sok Dara", technicianId: "t1", district: "Boeng Keng Kang", scheduledFor: "2026-11-24T16:30:00+07:00", createdAt: "2026-11-24T13:05:00+07:00", amount: null, distanceKm: 2.4, description: "All sockets upstairs stopped working after the rain." },
  { id: "j4", code: "FN-24066", title: "Replace water-heater wiring", category: "electrical", status: "accepted", customerName: "Monika Sar", technicianName: "Sok Dara", technicianId: "t1", district: "Toul Kork", scheduledFor: "2026-11-26T08:30:00+07:00", createdAt: "2026-11-23T10:15:00+07:00", amount: null, distanceKm: 3.8, description: "Wiring to shower heater is burnt near the switch." },
  { id: "j5", code: "FN-24051", title: "Shop lighting fault", category: "electrical", status: "working", customerName: "Bopha Ly", technicianName: "Sok Dara", technicianId: "t1", district: "Daun Penh", scheduledFor: "2026-11-24T10:00:00+07:00", createdAt: "2026-11-23T19:22:00+07:00", amount: null, distanceKm: 0.9, description: "Half the shop lights flicker and turn off." },
  { id: "j6", code: "FN-24040", title: "Socket replacement × 4", category: "electrical", status: "completed", customerName: "Pisey Hun", technicianName: "Sok Dara", technicianId: "t1", district: "Chamkar Mon", scheduledFor: "2026-11-23T15:00:00+07:00", createdAt: "2026-11-22T09:10:00+07:00", amount: 22, distanceKm: 1.6, description: "Old sockets loose and sparking." },
  { id: "j7", code: "FN-24033", title: "Inverter installation", category: "electrical", status: "completed", customerName: "Kosal Prak", technicianName: "Sok Dara", technicianId: "t1", district: "Sen Sok", scheduledFor: "2026-11-22T09:00:00+07:00", createdAt: "2026-11-20T11:45:00+07:00", amount: 45, distanceKm: 6.1, description: "Install backup inverter for fridge and router." },
  { id: "j8", code: "FN-24027", title: "Fan not spinning", category: "electrical", status: "cancelled", customerName: "Leakhena Tep", technicianName: "Sok Dara", technicianId: "t1", district: "Daun Penh", scheduledFor: "2026-11-21T17:00:00+07:00", createdAt: "2026-11-21T12:00:00+07:00", amount: null, distanceKm: 1.1, description: "Ceiling fan hums but does not spin." },
  { id: "j9", code: "FN-24018", title: "Meter box inspection", category: "electrical", status: "awaiting_confirmation", customerName: "Narith Sam", technicianName: "Sok Dara", technicianId: "t1", district: "Chamkar Mon", scheduledFor: "2026-11-24T08:00:00+07:00", createdAt: "2026-11-23T08:00:00+07:00", amount: 18, distanceKm: 1.4, description: "Burning smell from meter box." },
];

/** Customer-side preview: jobs for the signed-in preview customer. */
export const MOCK_CUSTOMER_JOBS: Job[] = [
  { ...MOCK_JOBS[2]!, technicianName: "Sok Dara" },
  { id: "c2", code: "FN-24060", title: "AC not cooling", category: "air-conditioning", status: "accepted", customerName: "You", technicianName: "Chan Vibol", technicianId: "t2", district: "Chamkar Mon", scheduledFor: "2026-11-26T10:00:00+07:00", createdAt: "2026-11-24T08:00:00+07:00", amount: null, distanceKm: 0.8, description: "Bedroom AC blows warm air." },
  { id: "c3", code: "FN-23990", title: "Router setup for new apartment", category: "networking", status: "completed", customerName: "You", technicianName: "Lim Sreypov", technicianId: "t5", district: "Daun Penh", scheduledFor: "2026-11-18T18:00:00+07:00", createdAt: "2026-11-17T09:00:00+07:00", amount: 15, distanceKm: 1.9, description: "Set up mesh Wi-Fi across two floors." },
];

export const MOCK_TECH_EARNINGS = {
  today: 40,
  month: 1186,
  commissionRate: 10,
  outstandingCommission: 36.4,
  settledCommission: 82.2,
  weekly: [
    { day: "Mon", value: 64 }, { day: "Tue", value: 38 }, { day: "Wed", value: 92 },
    { day: "Thu", value: 51 }, { day: "Fri", value: 77 }, { day: "Sat", value: 110 }, { day: "Sun", value: 40 },
  ],
};

export const MOCK_TECH_NOTIFICATIONS = [
  { id: "n1", text: "New request: Breaker keeps tripping in kitchen", time: "12 min ago", unread: true },
  { id: "n2", text: "Sopheap Keo sent you a photo", time: "20 min ago", unread: true },
  { id: "n3", text: "Commission settlement #S-118 confirmed", time: "Yesterday", unread: false },
];
