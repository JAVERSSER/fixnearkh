import type { ReactNode } from "react";
import { AdminShell } from "./admin-shell";
import { getCurrentAdmin } from "@/lib/data";
import { navFor } from "@/lib/nav";
import { getAttentionCount } from "@/lib/attention";

/** Server wrapper: resolves the admin + role-filtered nav, then renders the shell. */
export async function AdminPage({ title, children }: { title: string; children: ReactNode }) {
  const [admin, attention] = await Promise.all([getCurrentAdmin(), getAttentionCount()]);
  return <AdminShell nav={navFor(admin.role, { "/attention": attention })} admin={admin} title={title}>{children}</AdminShell>;
}
