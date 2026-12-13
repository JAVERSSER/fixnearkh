import { ModulePage } from "@/components/module-page";
import { PermissionMatrix } from "@/components/permission-matrix";
import { getPermissionMatrix } from "@/lib/modules";

export const metadata = { title: "Permissions" };

export default async function PermissionsPage() {
  const { roles, permissions } = await getPermissionMatrix();
  return (
    <ModulePage title="Permissions" description="What each admin role can do. The server checks these on every admin page; the sidebar hides what a role can't open.">
      <PermissionMatrix roles={roles} permissions={permissions} />
    </ModulePage>
  );
}
