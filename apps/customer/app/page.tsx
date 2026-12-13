import { CustomerShell } from "@/components/customer-shell";
import { MapHome } from "@/components/map-home/map-home";
import { LiveCustomerJobs } from "@/components/live-customer-jobs";
import { CURRENT_CUSTOMER, getDefaultOrigin, getDiscoveryTechnicians, getOpenRequests } from "@/lib/data";

export default async function HomePage() {
  const [technicians, origin, openRequests] = await Promise.all([getDiscoveryTechnicians(), getDefaultOrigin(), getOpenRequests()]);
  return (
    <CustomerShell fullBleed>
      <h1 className="sr-only">FixNear KH — find nearby technicians</h1>
      <LiveCustomerJobs customerId={CURRENT_CUSTOMER.id} />
      <MapHome technicians={technicians} defaultOrigin={origin} openRequests={openRequests} />
    </CustomerShell>
  );
}
