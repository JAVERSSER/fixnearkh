import { redirect } from "next/navigation";
import { Clock3, ClipboardList, XCircle } from "lucide-react";
import { formatDateTime } from "@fixnear/core";
import { Logo } from "@fixnear/ui";
import { ApplicationForm } from "@/components/application/application-form";
import { RefreshEvery, SignOutButton } from "@/components/session-redirect";
import { getMyApplication, getMyDisplayName, getTechnicianSession } from "@/lib/data";

export const metadata = { title: "Join FixNear Pro" };
export const dynamic = "force-dynamic";

/**
 * Signed in, but not an approved technician yet (0017):
 * no application → the form; pending → waiting for FixNear; rejected → the reason and the form again.
 */
export default async function NotLinkedPage() {
  const session = await getTechnicianSession();
  if (session.status === "signed_out") redirect("/sign-in");
  if (session.status === "linked") redirect("/");
  const [{ known, application: app }, displayName] = await Promise.all([getMyApplication(), getMyDisplayName()]);

  const header = (icon: React.ReactNode, tone: string, title: string, body: React.ReactNode) => (
    <>
      <div className={`mb-3 flex size-11 items-center justify-center rounded-xl ${tone}`}>{icon}</div>
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="mt-1 text-sm text-ink-muted">{body}</p>
    </>
  );

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-sunken px-4 py-10">
      <div className="mb-6"><Logo suffix="Pro" /></div>
      <div className="w-full max-w-2xl rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
        {!known ? (
          header(<ClipboardList className="size-5" aria-hidden />, "bg-warning-soft text-warning", "Applications aren't open yet",
            <>You&apos;re signed in as <b className="text-ink">{session.email}</b>. FixNear hasn&apos;t switched on technician applications yet (supabase/migrations/0017_technician_applications.sql). Contact FixNear support to join.</>)
        ) : app?.status === "pending" ? (
          <>
          <RefreshEvery seconds={30} />
          {header(<Clock3 className="size-5" aria-hidden />, "bg-warning-soft text-warning", "Waiting for FixNear to approve you",
            <>Thanks, {app.fullName}. We got your application on {formatDateTime(app.updatedAt)} and will call you on <b className="text-ink">{app.phone}</b> to check your details. Once an admin approves it, this page opens your technician app. Customers can&apos;t see you until then.</>)}
          </>
        ) : (
          <>
            {app?.status === "rejected"
              ? header(<XCircle className="size-5" aria-hidden />, "bg-danger-soft text-danger", "Your application needs changes",
                  <>FixNear said: <b className="text-ink">{app.rejectReason}</b>. Fix the details below and send it again, or contact FixNear support.</>)
              : header(<ClipboardList className="size-5" aria-hidden />, "bg-mint-soft text-brand", "Apply to work on FixNear",
                  <>You&apos;re signed in as <b className="text-ink">{session.email}</b>. Tell us about your work. FixNear checks every technician and approves your account before you can take jobs. Joining is free; after approval you pay a $5 monthly subscription to accept jobs.</>)}
            <div className="mt-5">
              <ApplicationForm
                resubmit={app?.status === "rejected"}
                initial={{
                  fullName: app?.fullName ?? displayName,
                  nameKm: app?.nameKm ?? "",
                  phone: app?.phone ?? "",
                  district: app?.district ?? "",
                  categories: app?.categories ?? [],
                  yearsExperience: app?.yearsExperience ?? 0,
                  bio: app?.bio ?? "",
                  lat: app?.lat ?? null,
                  lng: app?.lng ?? null,
                }}
              />
            </div>
          </>
        )}
        <div className="mt-5 border-t border-line pt-4"><SignOutButton /></div>
      </div>
    </main>
  );
}
