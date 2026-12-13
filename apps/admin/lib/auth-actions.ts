"use server";

import { redirect } from "next/navigation";
import { createClient } from "@fixnear/supabase/server";

export type AuthState = { error?: string; notice?: string } | undefined;

const DEMO_ENABLED = process.env.NEXT_PUBLIC_DEMO_LOGIN === "true";
const DEMO_PASSWORD = "FixNear#Demo2026";

async function signInWith(email: string, password: string): Promise<AuthState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message };
  await supabase.rpc("log_admin_sign_in"); // best effort: no-op for non-admins
  redirect("/");
}

export async function signIn(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  return signInWith(email, password);
}

/** One-click demo login (supabase/demo_admin_accounts.sql). Only when NEXT_PUBLIC_DEMO_LOGIN=true. */
export async function signInDemo(_prev: AuthState, form: FormData): Promise<AuthState> {
  if (!DEMO_ENABLED) return { error: "Demo login is turned off." };
  const email = String(form.get("email") ?? "");
  if (!/^demo\.[a-z]+@fixnear\.test$/.test(email)) return { error: "Unknown demo account." };
  const result = await signInWith(email, DEMO_PASSWORD);
  return result?.error ? { error: `${result.error} — did you run supabase/demo_admin_accounts.sql?` } : result;
}

/** Creates an account. It has no admin access until a super admin adds it on Admin users. */
export async function signUp(_prev: AuthState, form: FormData): Promise<AuthState> {
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (name.length < 2) return { error: "Enter your name." };
  if (!email || password.length < 8) return { error: "Use your email and a password of at least 8 characters." };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name: name } } });
  if (error) return { error: error.message };
  if (!data.session) return { notice: `Check ${email} for a confirmation link, then sign in.` };
  redirect("/no-access");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}
