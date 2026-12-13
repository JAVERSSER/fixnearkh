"use client";

import { useActionState, useState } from "react";
import { LogIn } from "lucide-react";
import { ROLE_LABEL, type AdminRole } from "@fixnear/core";
import { Button, Input } from "@fixnear/ui";
import { signIn, signInDemo, signUp, type AuthState } from "@/lib/auth-actions";

const DEMO_ENABLED = process.env.NEXT_PUBLIC_DEMO_LOGIN === "true";
const DEMO: { email: string; name: string; role: AdminRole }[] = [
  { email: "demo.admin@fixnear.test", name: "Vann Sophea", role: "super_admin" },
  { email: "demo.verify@fixnear.test", name: "Keo Bopha", role: "verification_staff" },
  { email: "demo.support@fixnear.test", name: "Meas Kosal", role: "customer_support" },
  { email: "demo.ops@fixnear.test", name: "Heng Rithy", role: "operations_staff" },
  { email: "demo.finance@fixnear.test", name: "Seng Malis", role: "finance_staff" },
  { email: "demo.marketing@fixnear.test", name: "Touch Sreypov", role: "marketing_staff" },
];

function Message({ state }: { state: AuthState }) {
  if (state?.error) return <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>;
  if (state?.notice) return <p role="status" className="rounded-lg bg-mint-soft px-3 py-2 text-sm text-brand-deep">{state.notice}</p>;
  return null;
}

export function SignInForm() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [inState, inAction, inPending] = useActionState(signIn, undefined);
  const [upState, upAction, upPending] = useActionState(signUp, undefined);
  const [demoState, demoAction, demoPending] = useActionState(signInDemo, undefined);

  return (
    <div className="flex flex-col gap-5 p-6">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">{mode === "in" ? "Sign in to FixNear Admin" : "Create an account"}</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {mode === "in" ? "Staff only. A super admin gives your account its role." : "After you sign up, ask a super admin to add your email on Admin users."}
        </p>
      </div>

      {mode === "in" ? (
        <form action={inAction} className="flex flex-col gap-3">
          <Input name="email" type="email" label="Email" autoComplete="email" required />
          <Input name="password" type="password" label="Password" autoComplete="current-password" required />
          <Message state={inState} />
          <Button type="submit" size="lg" fullWidth loading={inPending} leftIcon={<LogIn className="size-4" />}>Sign in</Button>
        </form>
      ) : (
        <form action={upAction} className="flex flex-col gap-3">
          <Input name="name" label="Your name" autoComplete="name" required />
          <Input name="email" type="email" label="Email" autoComplete="email" required />
          <Input name="password" type="password" label="Password" autoComplete="new-password" minLength={8} required />
          <Message state={upState} />
          <Button type="submit" size="lg" fullWidth loading={upPending}>Create account</Button>
        </form>
      )}

      <button type="button" onClick={() => setMode(mode === "in" ? "up" : "in")} className="text-sm font-medium text-brand hover:underline">
        {mode === "in" ? "New staff member? Create an account" : "Already have an account? Sign in"}
      </button>

      {DEMO_ENABLED && (
        <div className="border-t border-dashed border-line pt-4">
          <p className="mb-2 text-xs font-medium text-ink-muted">Demo accounts (local testing) · one per role</p>
          <form action={demoAction} className="grid gap-2">
            {DEMO.map((d) => (
              <button
                key={d.email}
                type="submit"
                name="email"
                value={d.email}
                disabled={demoPending}
                className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 text-left text-sm transition-colors hover:border-brand disabled:opacity-60"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{d.name}</span>
                  <span className="block truncate text-2xs text-ink-subtle">{d.email}</span>
                </span>
                <span className="shrink-0 rounded-full bg-mint-soft px-2 py-0.5 text-2xs font-medium text-brand-deep">{ROLE_LABEL[d.role]}</span>
              </button>
            ))}
          </form>
          <div className="mt-2"><Message state={demoState} /></div>
        </div>
      )}
    </div>
  );
}
