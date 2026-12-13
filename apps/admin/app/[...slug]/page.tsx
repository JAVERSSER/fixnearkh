import { notFound } from "next/navigation";
import { Construction } from "lucide-react";
import { Card, EmptyState } from "@fixnear/ui";
import { AdminPage } from "@/components/admin-page";
import { KNOWN_ROUTES } from "@/lib/nav";

const PHASE: Record<string, string> = {
  Overview: "Phase 6", Marketplace: "Phase 2–4", Verification: "Phase 2", Finance: "Phase 5", Marketing: "Phase 5", System: "Phase 1",
};

/** Honest placeholder for admin modules not built in the UI milestone. */
export default async function ModulePage({ params }: { params: Promise<{ slug: string[] }> }) {
  const route = KNOWN_ROUTES.get((await params).slug.join("/"));
  if (!route) notFound();
  return (
    <AdminPage title={route.label}>
      <h1 className="mb-5 text-lg font-semibold tracking-tight sm:text-xl">{route.label}</h1>
      <Card>
        <EmptyState icon={<Construction />} title={`${route.label} is scheduled for ${PHASE[route.section]}`} description="This module's navigation, permissions and layout are in place; its screens are built in a later roadmap phase." />
      </Card>
    </AdminPage>
  );
}
