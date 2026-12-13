import { TechnicianShell } from "@/components/technician-shell";
import { ProfileView } from "@/components/profile/profile-view";
import { getCurrentTechnician, getTechnicianSession } from "@/lib/data";

export const metadata = { title: "Profile" };

export default async function Page() {
  const [me, session] = await Promise.all([getCurrentTechnician(), getTechnicianSession()]);
  return (
    <TechnicianShell name={me.name} title="Profile">
      <ProfileView technician={me} email={session.status === "linked" ? session.email : ""} />
    </TechnicianShell>
  );
}
