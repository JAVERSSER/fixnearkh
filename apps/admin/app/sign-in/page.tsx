import { redirect } from "next/navigation";
import { Logo } from "@fixnear/ui";
import { SignInForm } from "@/components/sign-in-form";
import { getAdminSession } from "@/lib/data";

export const metadata = { title: "Sign in" };

export default async function SignInPage() {
  const session = await getAdminSession();
  if (session.status === "admin") redirect("/");
  if (session.status === "not_admin") redirect("/no-access");
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-sunken px-4 py-10">
      <div className="mb-6"><Logo suffix="Admin" /></div>
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface shadow-sm">
        <SignInForm />
      </div>
    </main>
  );
}
