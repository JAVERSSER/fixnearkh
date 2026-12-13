import { redirect } from "next/navigation";
import { getCategory, type CategorySlug, type WorkStatus } from "@fixnear/core";
import { Logo } from "@fixnear/ui";
import { SignIn, type DemoAccount } from "@fixnear/comms";
import { createClient } from "@fixnear/supabase/server";
import { getTechnicianSession } from "@/lib/data";
import { GoHomeWhenSignedIn } from "@/components/session-redirect";

export const metadata = { title: "Sign in" };

/** Accounts made by demo_accounts.sql (t1, t2) and demo_technician_accounts.sql (demo.<id>@). */
const NAMED: Record<string, string> = { t1: "demo.tech@fixnear.test", t2: "demo.tech2@fixnear.test" };
const demoEmail = (id: string) => `demo.${id.toLowerCase().replace(/[^a-z0-9]+/g, "-")}@fixnear.test`;

type Row = { id: string; name: string; photo_url: string | null; categories: string[]; district: string; work_status: WorkStatus };

/** One demo login per technician on the map. Only when NEXT_PUBLIC_DEMO_LOGIN=true (never in production). */
async function getDemoAccounts(): Promise<DemoAccount[] | undefined> {
  if (process.env.NEXT_PUBLIC_DEMO_LOGIN !== "true") return undefined;
  const supabase = await createClient();
  const { data, error } = await supabase.from("technicians").select("id, name, photo_url, categories, district, work_status").order("name");
  if (error || !data?.length) return undefined; // fall back to the built-in t1/t2 list
  return (data as Row[]).map((t) => ({
    emails: NAMED[t.id] ? [NAMED[t.id]!, demoEmail(t.id)] : [demoEmail(t.id)],
    name: t.name,
    role: [t.categories.slice(0, 2).map((c) => getCategory(c as CategorySlug)?.en ?? c).join(", "), t.district].filter(Boolean).join(" · "),
    avatarUrl: t.photo_url ?? undefined,
    status: t.work_status,
  }));
}

export default async function SignInPage() {
  const session = await getTechnicianSession();
  if (session.status === "linked") redirect("/");
  if (session.status === "not_linked") redirect("/not-linked");
  const demoAccounts = await getDemoAccounts();

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-sunken px-4 py-10">
      <div className="mb-6"><Logo suffix="Pro" /></div>
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface shadow-sm">
        <SignIn title="Sign in to FixNear Pro" hint="New technician? Create an account, then send your application — FixNear approves it before you can take jobs." demoAccounts={demoAccounts} />
      </div>
      <GoHomeWhenSignedIn />
    </main>
  );
}
