"use client";

import { useState } from "react";
import { Check, Minus } from "lucide-react";
import { Card, Chip } from "@fixnear/ui";

const LABEL: Record<string, string> = {
  "dashboard.view": "View dashboard", "analytics.view": "View analytics",
  "customers.manage": "Manage customers", "technicians.manage": "Manage technicians", "jobs.manage": "Manage jobs", "categories.manage": "Manage categories", "chats.monitor": "Read customer ↔ technician chats",
  "verification.review": "Review verification", "verification.requirements": "Edit requirements",
  "finance.view": "View finance", "finance.settle": "Record settlements", "commission.configure": "Set commission rate",
  "marketing.manage": "Manage promotions & coupons",
  "admins.manage": "Manage admin users", "settings.manage": "Change settings", "audit.view": "View audit logs",
};

/** Permission areas, matching the sidebar sections. */
const AREAS: { label: string; prefixes: string[] }[] = [
  { label: "Overview", prefixes: ["dashboard", "analytics"] },
  { label: "Marketplace", prefixes: ["customers", "technicians", "jobs", "categories", "chats"] },
  { label: "Verification", prefixes: ["verification"] },
  { label: "Finance", prefixes: ["finance", "commission"] },
  { label: "Marketing", prefixes: ["marketing"] },
  { label: "System", prefixes: ["admins", "settings", "audit"] },
];
const areaOf = (p: string) => AREAS.find((a) => a.prefixes.includes(p.split(".")[0]!))?.label ?? "Other";

type Role = { id: string; label: string; permissions: readonly string[] };

export function PermissionMatrix({ roles, permissions }: { roles: Role[]; permissions: readonly string[] }) {
  const [area, setArea] = useState<string | null>(null);
  const areas = [...AREAS.map((a) => a.label), ...(permissions.some((p) => areaOf(p) === "Other") ? ["Other"] : [])];
  const shown = area ? permissions.filter((p) => areaOf(p) === area) : permissions;

  return (
    <>
      <div role="group" aria-label="Filter by area" className="scrollbar-none -mx-4 mb-3 flex gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        <Chip active={area === null} onClick={() => setArea(null)} count={permissions.length}>All</Chip>
        {areas.map((a) => (
          <Chip key={a} active={area === a} onClick={() => setArea(area === a ? null : a)} count={permissions.filter((p) => areaOf(p) === a).length}>{a}</Chip>
        ))}
      </div>
      <p className="mb-2 text-xs text-ink-subtle sm:hidden">Swipe the table sideways to see every role.</p>
      <Card className="min-w-0 overflow-x-auto overscroll-x-contain">
        <table className="w-full min-w-[680px] text-sm sm:min-w-[760px]">
          <thead>
            <tr className="border-b border-line bg-bg text-2xs font-medium uppercase tracking-wide text-ink-subtle">
              <th scope="col" className="sticky left-0 z-10 w-36 bg-bg px-3 py-2.5 text-left shadow-[1px_0_0_var(--color-line)] sm:static sm:w-auto sm:px-5 sm:shadow-none">Permission</th>
              {roles.map((r) => <th key={r.id} scope="col" className="px-2 py-2.5 text-center">{r.label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((p) => (
              <tr key={p}>
                <th scope="row" className="sticky left-0 z-10 w-36 bg-surface px-3 py-2.5 text-left font-normal shadow-[1px_0_0_var(--color-line)] sm:static sm:w-auto sm:px-5 sm:shadow-none">
                  <span className="text-ink">{LABEL[p] ?? p}</span>
                  <span className="ml-2 hidden font-mono text-2xs text-ink-subtle sm:inline">{p}</span>
                </th>
                {roles.map((r) => (
                  <td key={r.id} className="px-2 py-2.5 text-center">
                    {r.permissions.includes(p)
                      ? <Check className="mx-auto size-4 text-brand" aria-label="Allowed" />
                      : <Minus className="mx-auto size-4 text-line-strong" aria-label="Not allowed" />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
