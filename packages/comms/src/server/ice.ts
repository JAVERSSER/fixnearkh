import "server-only";
import { createHmac } from "node:crypto";
import { createClient } from "@fixnear/supabase/server";

type IceServer = { urls: string | string[]; username?: string; credential?: string };

const STUN: IceServer = { urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] };
/** Long enough for any call; leaked credentials stop working after this. */
const TTL_SECONDS = 4 * 60 * 60;

/**
 * GET /api/ice — STUN/TURN servers for signed-in users.
 * The TURN secret stays here; browsers only get credentials that expire.
 */
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return Response.json({ error: "Not signed in" }, { status: 401 });

  let turn: IceServer[] = [];
  try {
    turn = await getTurnServers(data.claims.sub);
  } catch (e) {
    console.error("[comms] TURN credentials failed; calls will use STUN only", e);
  }
  return Response.json({ iceServers: [STUN, ...turn] }, { headers: { "Cache-Control": "no-store" } });
}

async function getTurnServers(userId: string): Promise<IceServer[]> {
  const { CLOUDFLARE_TURN_KEY_ID, CLOUDFLARE_TURN_API_TOKEN, TURN_SERVER_URL, TURN_SERVER_SECRET } = process.env;

  if (CLOUDFLARE_TURN_KEY_ID && CLOUDFLARE_TURN_API_TOKEN) {
    const response = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${CLOUDFLARE_TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CLOUDFLARE_TURN_API_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: TTL_SECONDS }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`Cloudflare TURN: HTTP ${response.status}`);
    const { iceServers } = (await response.json()) as { iceServers: IceServer | IceServer[] };
    // Browsers block port 53, which only slows connecting down.
    return [iceServers].flat().map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => !/:53(\?|$)/.test(u)) })).filter((s) => s.urls.length);
  }

  if (TURN_SERVER_URL && TURN_SERVER_SECRET) {
    // coturn "use-auth-secret": username is the expiry time, password is its HMAC.
    const username = `${Math.floor(Date.now() / 1000) + TTL_SECONDS}:${userId}`;
    const credential = createHmac("sha1", TURN_SERVER_SECRET).update(username).digest("base64");
    return [{ urls: TURN_SERVER_URL.split(",").map((u) => u.trim()), username, credential }];
  }
  return [];
}
