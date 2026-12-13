"use client";

import { useEffect, useState, type FormEvent } from "react";
import { MessageCircle, Search } from "lucide-react";
import type { WorkStatus } from "@fixnear/core";
import { Avatar, Button, Input } from "@fixnear/ui";
import { useComms } from "../provider";

/**
 * Demo accounts (supabase/demo_*accounts.sql). Shown only when
 * NEXT_PUBLIC_DEMO_LOGIN=true (local testing) — never set it in production.
 */
const DEMO_ENABLED = process.env.NEXT_PUBLIC_DEMO_LOGIN === "true";
const DEMO_PASSWORD = "FixNear#Demo2026";
const IS_TECHNICIAN_APP = process.env.NEXT_PUBLIC_AUTH_COOKIE === "fixnear-technician-auth";

export type DemoAccount = {
  /** Tried in order until one signs in (an account may come from either demo script). */
  emails: string[];
  name: string;
  role: string;
  avatarUrl?: string;
  status?: WorkStatus;
};

const DEFAULT_DEMO_ACCOUNTS: DemoAccount[] = IS_TECHNICIAN_APP
  ? [
      { emails: ["demo.tech@fixnear.test"], name: "Sok Dara", role: "Electrician · busy job board, 2 chats" },
      { emails: ["demo.tech2@fixnear.test"], name: "Chan Vibol", role: "AC & appliances · 1 job in progress" },
    ]
  : [
      { emails: ["demo.customer@fixnear.test"], name: "Chantha Sok", role: "Customer · 2 chats, call history" },
      { emails: ["demo.customer2@fixnear.test"], name: "Rachana Lim", role: "Customer · 1 chat" },
    ];

type DemoCustomerRow = { email: string; name: string; avatar_url: string | null; district: string | null; chats: number };

/** Customer app: every demo customer from demo_customer_logins() (supabase/demo_customer_accounts.sql). */
function useDemoCustomers(enabled: boolean) {
  const { supabase } = useComms();
  const [accounts, setAccounts] = useState<DemoAccount[]>();
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    supabase.rpc("demo_customer_logins").then(({ data, error }) => {
      // Before the script has run the function is missing: keep the built-in two.
      if (!live || error || !Array.isArray(data) || data.length === 0) return;
      setAccounts((data as DemoCustomerRow[]).map((c) => ({
        emails: [c.email],
        name: c.name,
        avatarUrl: c.avatar_url ?? undefined,
        role: ["Customer", c.district, c.chats ? `${c.chats} chat${c.chats === 1 ? "" : "s"}` : "no chats yet"].filter(Boolean).join(" · "),
      })));
    });
    return () => { live = false; };
  }, [enabled, supabase]);
  return accounts;
}

/** Email + password with Supabase Auth. The database creates the profile. */
export function SignIn({ hint, title, demoAccounts: given }: { hint: string; title?: string; demoAccounts?: DemoAccount[] }) {
  const { supabase } = useComms();
  const demoCustomers = useDemoCustomers(DEMO_ENABLED && !IS_TECHNICIAN_APP && !given);
  const demoAccounts = given ?? demoCustomers ?? DEFAULT_DEMO_ACCOUNTS;
  const [mode, setMode] = useState<"in" | "up">("in");
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [confirmEmail, setConfirmEmail] = useState<string>();

  const [demoQuery, setDemoQuery] = useState("");

  async function signInDemo(account: DemoAccount) {
    const key = account.emails[0]!;
    setDemoBusy(key);
    setError(undefined);
    let failure: string | undefined;
    for (const email of account.emails) {
      const { error } = await supabase.auth.signInWithPassword({ email, password: DEMO_PASSWORD });
      if (!error) { failure = undefined; break; }
      failure = error.message;
    }
    if (failure) {
      const script = IS_TECHNICIAN_APP ? "supabase/demo_technician_accounts.sql" : "supabase/demo_customer_accounts.sql";
      setError(`${account.name}: ${failure} — did you run ${script}?`);
    }
    setDemoBusy(undefined);
  }

  const q = demoQuery.trim().toLowerCase();
  const shownDemo = q ? demoAccounts.filter((a) => `${a.name} ${a.role}`.toLowerCase().includes(q)) : demoAccounts;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    setBusy(true);
    setError(undefined);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: String(form.get("name")).trim() }, emailRedirectTo: `${location.origin}/messages` },
      });
      if (error) setError(error.message);
      else if (!data.session) setConfirmEmail(email);
    }
    setBusy(false);
  }

  return (
    <div className="m-auto w-full max-w-sm px-5 py-8">
      <div className="mb-3 flex size-11 items-center justify-center rounded-xl bg-mint-soft text-brand"><MessageCircle className="size-5" aria-hidden /></div>
      <h2 className="text-lg font-semibold">{mode === "in" ? (title ?? "Sign in to message and call") : "Create your account"}</h2>
      <p className="mt-1 text-sm text-ink-muted">{hint}</p>
      {DEMO_ENABLED && mode === "in" && !confirmEmail && (
        <div className="mt-5 rounded-xl border border-dashed border-brand/40 bg-mint-soft/50 p-3">
          <p className="mb-2 flex items-baseline justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-brand-deep">
            Demo accounts (testing only)
            <span className="font-medium normal-case tracking-normal text-ink-subtle">{demoAccounts.length}</span>
          </p>
          {demoAccounts.length > 4 && (
            <label className="relative mb-2 block">
              <span className="sr-only">Search demo accounts</span>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-subtle" aria-hidden />
              <input type="search" value={demoQuery} onChange={(e) => setDemoQuery(e.target.value)} placeholder={IS_TECHNICIAN_APP ? "Search name, service, district" : "Search name or district"} className="h-8 w-full rounded-lg border border-line bg-surface pl-8 pr-2 text-xs outline-none placeholder:text-ink-subtle focus:border-brand" />
            </label>
          )}
          <ul className="-mr-1 flex max-h-72 flex-col gap-1.5 overflow-y-auto pr-1">
            {shownDemo.map((a) => (
              <li key={a.emails[0]}>
                <button
                  type="button"
                  disabled={demoBusy !== undefined}
                  onClick={() => signInDemo(a)}
                  className="flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-left text-sm transition-colors hover:border-brand disabled:opacity-60"
                >
                  <Avatar name={a.name} src={a.avatarUrl} size="sm" status={a.status} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{a.name}</span>
                    <span className="block truncate text-xs text-ink-muted">{a.role}</span>
                  </span>
                  <span className="shrink-0 text-xs font-medium text-brand">{demoBusy === a.emails[0] ? "Signing in…" : "Sign in"}</span>
                </button>
              </li>
            ))}
            {shownDemo.length === 0 && <li className="py-2 text-center text-xs text-ink-muted">No match</li>}
          </ul>
        </div>
      )}
      {confirmEmail ? (
        <p role="status" className="mt-5 rounded-xl bg-mint-soft p-4 text-sm text-brand-deep">We sent a link to <b>{confirmEmail}</b>. Open it to confirm your email, then sign in here.</p>
      ) : (
        <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
          {mode === "up" && <Input name="name" label="Your name" autoComplete="name" maxLength={80} required />}
          <Input name="email" type="email" label="Email" autoComplete="email" required />
          <Input name="password" type="password" label="Password" autoComplete={mode === "in" ? "current-password" : "new-password"} minLength={mode === "up" ? 8 : undefined} hint={mode === "up" ? "At least 8 characters" : undefined} required />
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button type="submit" size="lg" fullWidth loading={busy}>{mode === "in" ? "Sign in" : "Create account"}</Button>
        </form>
      )}
      <button type="button" onClick={() => { setMode(mode === "in" || confirmEmail ? (confirmEmail ? "in" : "up") : "in"); setConfirmEmail(undefined); setError(undefined); }} className="mt-4 text-sm font-medium text-brand hover:underline">
        {confirmEmail ? "Back to sign in" : mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
      </button>
    </div>
  );
}
