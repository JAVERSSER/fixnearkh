import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseEnv } from "./env";

/** Supabase client for Client Components ("use client"). */
export function createClient() {
  const { url, publishableKey, cookieOptions } = getSupabaseEnv();
  return createBrowserClient(url, publishableKey, { cookieOptions });
}
