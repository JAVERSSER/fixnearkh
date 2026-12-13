import type { NextRequest } from "next/server";
import { updateSession } from "@fixnear/supabase/proxy";

export async function proxy(request: NextRequest) {
  const { response } = await updateSession(request);
  return response;
}

export const config = {
  // Skip Next.js internals, the map worker and static files.
  matcher: [
    "/((?!_next/static|_next/image|maplibre/|favicon.ico|icon.svg|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
