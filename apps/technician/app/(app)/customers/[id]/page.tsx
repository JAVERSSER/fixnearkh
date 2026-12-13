import { notFound } from "next/navigation";
import { createClient } from "@fixnear/supabase/server";
import { TechnicianShell } from "@/components/technician-shell";
import { CustomerProfileView, type CustomerProfile } from "@/components/customers/customer-profile-view";
import { getCurrentTechnician } from "@/lib/data";

export const metadata = { title: "Customer" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = { params: Promise<{ id: string }> };

/** A customer this technician chats with. Opened from the name in a Messages thread. */
export default async function Page({ params }: Props) {
  const [me, { id }] = await Promise.all([getCurrentTechnician(), params]);
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("customer_profile", { p_customer_id: id });
  if (error) {
    const missing = error.code === "PGRST202"; // function not in the database yet
    throw new Error(missing ? "Supabase: customer profiles need supabase/migrations/0010_chat_profiles.sql. Run it in the SQL Editor." : `Supabase: could not load the customer — ${error.message}`);
  }
  // Null when this technician has no conversation with them: their account stays private.
  if (!data) notFound();

  return (
    <TechnicianShell name={me.name} title="Customer">
      <CustomerProfileView customer={data as CustomerProfile} />
    </TechnicianShell>
  );
}
