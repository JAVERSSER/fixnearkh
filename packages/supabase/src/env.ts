/**
 * Public Supabase settings. Each variable is read with a literal
 * `process.env.NEXT_PUBLIC_*` access so Next.js can inline it into
 * the browser bundle.
 */
export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      "Missing Supabase env. Set NEXT_PUBLIC_SUPABASE_URL and " +
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in apps/<app>/.env.local.",
    );
  }

  // Cookies are shared between ports on localhost. A name per app (set in its
  // next.config.ts) lets a customer and a technician be signed in side by side.
  const authCookie = process.env.NEXT_PUBLIC_AUTH_COOKIE;

  return { url, publishableKey, cookieOptions: authCookie ? { name: authCookie } : undefined };
}
