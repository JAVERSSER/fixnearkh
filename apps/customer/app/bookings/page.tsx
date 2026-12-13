import { CustomerShell } from "@/components/customer-shell";
import { CustomerJobs } from "@/components/customer-jobs";
import { LiveCustomerJobs } from "@/components/live-customer-jobs";
import { CURRENT_CUSTOMER, getCustomerJobs, getDefaultOrigin, getWorkPhotos } from "@/lib/data";

export const metadata = { title: "My jobs" };

export default async function JobsPage() {
  const jobs = await getCustomerJobs();
  const [photos, origin] = await Promise.all([getWorkPhotos(jobs), getDefaultOrigin()]);
  return (
    <CustomerShell>
      <LiveCustomerJobs customerId={CURRENT_CUSTOMER.id} />
      <CustomerJobs jobs={jobs} photos={photos} origin={origin} />
    </CustomerShell>
  );
}
