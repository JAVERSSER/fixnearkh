import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CustomerShell } from "@/components/customer-shell";
import { TechnicianProfile } from "@/components/profile/technician-profile";
import { LiveCustomerJobs } from "@/components/live-customer-jobs";
import { CURRENT_CUSTOMER, getOpenJobWithTechnician, getTechnicianProfile } from "@/lib/data";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTechnicianProfile((await params).id);
  return { title: t ? `${t.name} — technician` : "Technician not found" };
}

export default async function TechnicianPage({ params }: Props) {
  const { id } = await params;
  const [technician, activeJob] = await Promise.all([getTechnicianProfile(id), getOpenJobWithTechnician(id)]);
  if (!technician) notFound();
  return (
    <CustomerShell hideMobileNav>
      <LiveCustomerJobs customerId={CURRENT_CUSTOMER.id} />
      <Suspense>
        <TechnicianProfile technician={technician} activeJob={activeJob} />
      </Suspense>
    </CustomerShell>
  );
}
