import {
  BadgeCheck, BarChart3, BellRing, UserPlus, BriefcaseBusiness, CreditCard, FileStack, Gauge, IdCard, KeyRound, LayoutGrid, ListChecks, MapPinned,
  Megaphone, MessagesSquare, Receipt, ScrollText, Settings, ShieldUser, TicketPercent, Trophy, Users,
} from "lucide-react";
import { can, type AdminRole, type Permission } from "@fixnear/core";
import type { NavSection } from "@fixnear/ui";

type Item = { href: string; label: string; icon: React.ReactNode; perm: Permission; badge?: number };

const SECTIONS: { title: string; items: Item[] }[] = [
  { title: "Overview", items: [
    { href: "/", label: "Dashboard", icon: <Gauge />, perm: "dashboard.view" },
    { href: "/attention", label: "Needs attention", icon: <BellRing />, perm: "dashboard.view" },
    { href: "/analytics", label: "Analytics", icon: <BarChart3 />, perm: "analytics.view" },
    { href: "/top-technicians", label: "Top technicians", icon: <Trophy />, perm: "analytics.view" },
  ] },
  { title: "Marketplace", items: [
    { href: "/customers", label: "Customers", icon: <Users />, perm: "customers.manage" },
    { href: "/technicians", label: "Technician map", icon: <MapPinned />, perm: "technicians.manage" },
    { href: "/technician-info", label: "Technician info", icon: <IdCard />, perm: "technicians.manage" },
    { href: "/jobs", label: "Jobs", icon: <BriefcaseBusiness />, perm: "jobs.manage" },
    { href: "/chats", label: "Chats", icon: <MessagesSquare />, perm: "chats.monitor" },
    { href: "/categories", label: "Categories", icon: <LayoutGrid />, perm: "categories.manage" },
  ] },
  { title: "Verification", items: [
    { href: "/join-requests", label: "Join requests", icon: <UserPlus />, perm: "verification.review" },
    { href: "/verification", label: "Applications", icon: <BadgeCheck />, perm: "verification.review" },
    { href: "/documents", label: "Documents", icon: <FileStack />, perm: "verification.review" },
    { href: "/requirements", label: "Requirements", icon: <ListChecks />, perm: "verification.requirements" },
  ] },
  { title: "Finance", items: [
    { href: "/subscriptions", label: "Subscriptions", icon: <CreditCard />, perm: "finance.view" },
    { href: "/transactions", label: "Transactions", icon: <Receipt />, perm: "finance.view" },
  ] },
  { title: "Marketing", items: [
    { href: "/promotions", label: "Promotions", icon: <Megaphone />, perm: "marketing.manage" },
    { href: "/coupons", label: "Coupons", icon: <TicketPercent />, perm: "marketing.manage" },
  ] },
  { title: "System", items: [
    { href: "/admins", label: "Admin users", icon: <ShieldUser />, perm: "admins.manage" },
    { href: "/permissions", label: "Permissions", icon: <KeyRound />, perm: "admins.manage" },
    { href: "/settings", label: "Settings", icon: <Settings />, perm: "dashboard.view" },
    { href: "/audit-logs", label: "Audit logs", icon: <ScrollText />, perm: "audit.view" },
  ] },
];

/** Navigation filtered by role (UI convenience — the server still enforces). */
export function navFor(role: AdminRole, badges: Record<string, number> = {}): NavSection[] {
  return SECTIONS.map((s) => ({
    title: s.title,
    items: s.items.filter((i) => can(role, i.perm)).map(({ perm: _p, ...rest }) => ({ ...rest, badge: badges[rest.href] ?? rest.badge })),
  })).filter((s) => s.items.length);
}

export const KNOWN_ROUTES = new Map(SECTIONS.flatMap((s) => s.items.map((i) => [i.href.slice(1), { label: i.label, section: s.title }] as const)));

