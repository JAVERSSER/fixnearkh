import "server-only";
import { createHmac } from "node:crypto";

/**
 * ABA PayWay — KHQR payments for technician subscriptions.
 *
 * Server only: the API key signs every request and must never reach the browser.
 * Env (apps/technician/.env.local):
 *   PAYWAY_MERCHANT_ID   from ABA when your merchant account is opened
 *   PAYWAY_API_KEY       "API key" (a.k.a. public key) from ABA
 *   PAYWAY_BASE_URL      https://checkout-sandbox.payway.com.kh (default) or https://checkout.payway.com.kh
 *   NEXT_PUBLIC_TECHNICIAN_URL  public https URL of this app, for ABA's callback
 *
 * Every request carries `hash` = base64(HMAC-SHA512(fields joined in order, API key)).
 */

const SANDBOX = "https://checkout-sandbox.payway.com.kh";

export function paywayConfig() {
  const merchantId = process.env.PAYWAY_MERCHANT_ID;
  const apiKey = process.env.PAYWAY_API_KEY;
  if (!merchantId || !apiKey) return null;
  const baseUrl = (process.env.PAYWAY_BASE_URL || SANDBOX).replace(/\/+$/, "");
  const appUrl = (process.env.NEXT_PUBLIC_TECHNICIAN_URL || "").replace(/\/+$/, "");
  return { merchantId, apiKey, baseUrl, appUrl, sandbox: baseUrl === SANDBOX };
}
type Config = NonNullable<ReturnType<typeof paywayConfig>>;

function sign(apiKey: string, fields: string[]) {
  return createHmac("sha512", apiKey).update(fields.join("")).digest("base64");
}
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

/** YYYYMMDDHHmmss in UTC, as PayWay expects. */
function reqTime() {
  return new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
}

async function post<T>(cfg: Config, path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${cfg.baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`ABA PayWay ${path} returned ${res.status}: ${text.slice(0, 200)}`);
  }
  if (!res.ok) throw new Error(`ABA PayWay ${path} returned ${res.status}: ${text.slice(0, 200)}`);
  return json as T;
}

export type KhqrResult = { qrImage: string | null; qrString: string | null; deeplink: string | null; appStore: string | null; playStore: string | null };

/** Asks PayWay for an ABA KHQR for one checkout. */
export async function generateKhqr(
  cfg: Config,
  input: { tranId: string; amount: number; description: string; firstName: string; lifetimeMinutes?: number },
): Promise<KhqrResult> {
  const t = reqTime();
  const amount = input.amount.toFixed(2);
  const items = b64(JSON.stringify([{ name: input.description, quantity: 1, price: Number(amount) }]));
  const callbackUrl = cfg.appUrl ? b64(`${cfg.appUrl}/api/payway/callback`) : "";
  const f = {
    req_time: t,
    merchant_id: cfg.merchantId,
    tran_id: input.tranId,
    amount,
    items,
    first_name: input.firstName.slice(0, 20),
    last_name: "",
    email: "",
    phone: "",
    purchase_type: "purchase",
    payment_option: "abapay_khqr",
    callback_url: callbackUrl,
    return_deeplink: "",
    currency: "USD",
    custom_fields: "",
    return_params: "",
    payout: "",
    lifetime: String(input.lifetimeMinutes ?? 15),
    qr_image_template: "template3_color",
  };
  // Hash order is the order of `f` above — do not reorder.
  const hash = sign(cfg.apiKey, Object.values(f));
  const body: Record<string, unknown> = { ...f, amount: Number(amount), lifetime: Number(f.lifetime), hash };
  for (const k of ["last_name", "email", "phone", "return_deeplink", "custom_fields", "return_params", "payout"]) delete body[k];

  type Res = { status?: { code?: string; message?: string }; qrString?: string; qrImage?: string; abapay_deeplink?: string; app_store?: string; play_store?: string };
  const res = await post<Res>(cfg, "/api/payment-gateway/v1/payments/generate-qr", body);
  const code = String(res.status?.code ?? "");
  if (code !== "0" && code !== "00") throw new Error(`ABA PayWay: ${res.status?.message || "could not create the QR"} (code ${code || "?"})`);
  const img = res.qrImage ?? null;
  return {
    qrImage: img && !img.startsWith("data:") ? `data:image/png;base64,${img}` : img,
    qrString: res.qrString ?? null,
    deeplink: res.abapay_deeplink ?? null,
    appStore: res.app_store ?? null,
    playStore: res.play_store ?? null,
  };
}

export type TransactionState =
  | { state: "approved"; amount: number; currency: string; apv: string | null }
  | { state: "pending" }
  | { state: "failed"; reason: string };

/** The source of truth for whether a checkout was paid: never trust the callback body alone. */
export async function checkTransaction(cfg: Config, tranId: string): Promise<TransactionState> {
  const t = reqTime();
  const hash = sign(cfg.apiKey, [t, cfg.merchantId, tranId]);
  type Res = {
    data?: { payment_status_code?: number; payment_status?: string; payment_amount?: number; total_amount?: number; payment_currency?: string; apv?: string | null };
    status?: { code?: string; message?: string };
  };
  const res = await post<Res>(cfg, "/api/payment-gateway/v1/payments/check-transaction-2", { req_time: t, merchant_id: cfg.merchantId, tran_id: tranId, hash });
  const code = String(res.status?.code ?? "");
  const d = res.data;
  if ((code !== "0" && code !== "00") || !d) {
    // Not found yet usually means the customer hasn't scanned: keep waiting.
    return { state: "pending" };
  }
  const status = String(d.payment_status ?? "").toUpperCase();
  if (d.payment_status_code === 0 || status === "APPROVED") {
    return { state: "approved", amount: Number(d.payment_amount ?? d.total_amount ?? 0), currency: d.payment_currency ?? "USD", apv: d.apv ?? null };
  }
  if (status === "PENDING" || d.payment_status_code === 2) return { state: "pending" };
  return { state: "failed", reason: status || `code ${d.payment_status_code}` };
}
