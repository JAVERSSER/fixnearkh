import { TechnicianShell } from "@/components/technician-shell";
import { ProfileView } from "@/components/profile/profile-view";
import { TopTechniciansCard } from "@/components/top-technicians-card";
import { getCurrentTechnician, getMonthlyLeaderboard, getTechnicianSession } from "@/lib/data";

export const metadata = { title: "Profile" };

export default async function Page() {
  const [me, session, leaderboard] = await Promise.all([getCurrentTechnician(), getTechnicianSession(), getMonthlyLeaderboard()]);
  return (
    <TechnicianShell name={me.name} title="Profile">
      <ProfileView
        technician={me}
        email={session.status === "linked" ? session.email : ""}
        leaderboard={leaderboard && <TopTechniciansCard month={leaderboard.month} topN={leaderboard.topN} entries={leaderboard.entries} meId={me.id} />}
      />
    </TechnicianShell>
  );
}
