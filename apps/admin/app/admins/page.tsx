import { ModulePage } from "@/components/module-page";
import { AdminUsers } from "@/components/admin-users";
import { getAdmins } from "@/lib/modules";

export const metadata = { title: "Admin users" };

export default async function AdminsPage() {
  const { current, admins } = await getAdmins();
  return (
    <ModulePage title="Admin users" description="Who can sign in to FixNear Admin and what their role allows (see Permissions). Every change is audit-logged.">
      <AdminUsers admins={admins} currentUserId={current.id} />
    </ModulePage>
  );
}
