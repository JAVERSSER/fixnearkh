/** Customer-side preview: the signed-in preview customer's account. */
export type MockAddress = { id: string; label: string; line: string; district: string; isDefault?: boolean };
export type MockCoupon = { id: string; code: string; title: string; discount: string; expiresAt: string; used?: boolean };
export type MockTransaction = { id: string; jobCode: string; title: string; technicianName: string; date: string; amount: number; method: "cash" | "aba" | "khqr" };

export const MOCK_CUSTOMER_PROFILE = {
  id: "c1",
  name: "Preview Customer",
  phone: "+855 12 345 678",
  email: "customer@example.com",
  memberSince: "2026-03-14T00:00:00+07:00",
  addresses: [
    { id: "a1", label: "Home", line: "St. 294, House 18B", district: "Chamkar Mon", isDefault: true },
    { id: "a2", label: "Office", line: "Vattanac Tower, Floor 12", district: "Daun Penh" },
  ] satisfies MockAddress[],
  coupons: [
    { id: "cp1", code: "WELCOME10", title: "Welcome discount", discount: "10% off", expiresAt: "2026-12-31T23:59:00+07:00" },
    { id: "cp2", code: "AC5", title: "Air-conditioning service", discount: "$5 off", expiresAt: "2026-12-15T23:59:00+07:00" },
    { id: "cp3", code: "FIRSTFIX", title: "First job", discount: "$3 off", expiresAt: "2026-06-30T23:59:00+07:00", used: true },
  ] satisfies MockCoupon[],
  transactions: [
    { id: "tx1", jobCode: "FN-23990", title: "Router setup for new apartment", technicianName: "Lim Sreypov", date: "2026-11-18T19:30:00+07:00", amount: 15, method: "cash" },
    { id: "tx2", jobCode: "FN-23712", title: "Water pump repair", technicianName: "Chan Vibol", date: "2026-10-02T11:10:00+07:00", amount: 28, method: "khqr" },
    { id: "tx3", jobCode: "FN-23488", title: "Socket replacement × 2", technicianName: "Sok Dara", date: "2026-08-21T16:45:00+07:00", amount: 12, method: "cash" },
  ] satisfies MockTransaction[],
};
