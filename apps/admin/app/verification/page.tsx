import { Suspense } from "react";
import { AdminPage } from "@/components/admin-page";
import { PageHeader } from "@/components/page-header";
import { VerificationCenter } from "@/components/verification/verification-center";
import { getCurrentAdmin, getVerificationQueue, getVerificationRequirements } from "@/lib/data";

export const metadata = { title: "Verification" };

export default async function VerificationPage() {
  const [queue, requirements, admin] = await Promise.all([getVerificationQueue(), getVerificationRequirements(), getCurrentAdmin()]);
  return (
    <AdminPage title="Verification">
      <PageHeader title="Technician verification" description="Review identity and qualification documents. Every view and decision is audit-logged." />
      <Suspense>
        <VerificationCenter initial={queue} requirements={requirements} reviewer={admin.name} />
      </Suspense>
    </AdminPage>
  );
}
