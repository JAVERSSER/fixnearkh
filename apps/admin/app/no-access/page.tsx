import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut, ShieldAlert } from "lucide-react";
import { ROLE_LABEL } from "@fixnear/core";
import { Button, Logo, buttonClasses } from "@fixnear/ui";
import { getAdminSession } from "@/lib/data";
import { signOut } from "@/lib/auth-actions";

export const metadata = { title: "No access" };

export default async function NoAccessPage({ searchParams }: { searchParams: Promise<{ need?: string }> }) {
  const [session, { need }] = await Promise.all([getAdminSession(), searchParams]);
  if (session.status === "signed_out") redirect("/sign-in");
  const isAdmin = session.status === "admin";
  const email = isAdmin ? session.admin.email : session.email;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-sunken px-4 py-10">
      <div className="mb-6"><Logo suffix="Admin" /></div>
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center shadow-sm">
        <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl bg-warning-soft text-warning"><ShieldAlert className="size-5" /></div>
        {session.status === "not_admin" && session.setupNeeded ? (
          <>
            <h1 className="text-lg font-semibold">Admin sign-in isn't set up in the database yet</h1>
            <p className="mt-1 text-sm text-ink-muted">
              In Supabase Dashboard → SQL Editor, run <code className="font-mono text-xs">supabase/migrations/0008_admin_auth.sql</code>, then{" "}
              <code className="font-mono text-xs">supabase/demo_admin_accounts.sql</code> for the demo logins. Then sign out and sign in again.
            </p>
          </>
        ) : isAdmin ? (
          <>
            <h1 className="text-lg font-semibold">Your role can't open this page</h1>
            <p className="mt-1 text-sm text-ink-muted">
              You're signed in as {email} ({ROLE_LABEL[session.admin.role]}){need ? <>, and this page needs <code className="font-mono text-xs">{need}</code></> : null}. Ask a super admin if you need it.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-lg font-semibold">This account isn't an admin</h1>
            <p className="mt-1 text-sm text-ink-muted">You're signed in as {email}. A super admin must add this email on the Admin users page before you can use FixNear Admin.</p>
          </>
        )}
        <div className="mt-5 flex justify-center gap-2">
          {isAdmin && <Link href="/" className={buttonClasses({ variant: "outline" })}>Back to dashboard</Link>}
          <form action={signOut}><Button type="submit" variant={isAdmin ? "ghost" : "outline"} leftIcon={<LogOut className="size-4" />}>Sign out</Button></form>
        </div>
      </div>
    </main>
  );
}
