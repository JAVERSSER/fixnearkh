/**
 * Admin RBAC. The server checks `can(role, permission)` on every admin
 * route/action (and RLS mirrors it); the UI uses it only to hide navigation.
 */
export type AdminRole = "super_admin" | "verification_staff" | "customer_support" | "operations_staff" | "finance_staff" | "marketing_staff";

export type Permission =
  | "dashboard.view" | "analytics.view"
  | "customers.manage" | "technicians.manage" | "jobs.manage" | "categories.manage" | "chats.monitor"
  | "verification.review" | "verification.requirements"
  | "finance.view" | "finance.settle" | "commission.configure"
  | "marketing.manage"
  | "admins.manage" | "settings.manage" | "audit.view";

const ALL: Permission[] = ["dashboard.view", "analytics.view", "customers.manage", "technicians.manage", "jobs.manage", "categories.manage", "chats.monitor", "verification.review", "verification.requirements", "finance.view", "finance.settle", "commission.configure", "marketing.manage", "admins.manage", "settings.manage", "audit.view"];

export const ROLE_PERMISSIONS: Record<AdminRole, Permission[]> = {
  super_admin: ALL,
  verification_staff: ["dashboard.view", "technicians.manage", "verification.review"],
  customer_support: ["dashboard.view", "customers.manage", "technicians.manage", "jobs.manage", "chats.monitor"],
  operations_staff: ["dashboard.view", "analytics.view", "technicians.manage", "jobs.manage", "categories.manage", "verification.requirements"],
  finance_staff: ["dashboard.view", "analytics.view", "finance.view", "finance.settle"],
  marketing_staff: ["dashboard.view", "analytics.view", "marketing.manage"],
};

export const ROLE_LABEL: Record<AdminRole, string> = {
  super_admin: "Super Admin",
  verification_staff: "Verification Staff",
  customer_support: "Customer Support",
  operations_staff: "Operations Staff",
  finance_staff: "Finance Staff",
  marketing_staff: "Marketing Staff",
};

export function can(role: AdminRole, permission: Permission) {
  return ROLE_PERMISSIONS[role].includes(permission);
}
