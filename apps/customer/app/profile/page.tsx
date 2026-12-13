import { CustomerShell } from "@/components/customer-shell";
import { CustomerProfile } from "@/components/customer-profile";
import { getCustomerProfile } from "@/lib/data";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  return (
    <CustomerShell>
      <CustomerProfile profile={await getCustomerProfile()} />
    </CustomerShell>
  );
}
