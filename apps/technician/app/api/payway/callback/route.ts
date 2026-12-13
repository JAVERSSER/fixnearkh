import { NextResponse, type NextRequest } from "next/server";
import { settleCheckout } from "@/lib/subscription-checkout";

/**
 * ABA PayWay calls this (callback_url) after a KHQR is paid. Its body is only
 * a hint: settleCheckout re-checks the transaction with PayWay's API before
 * anything is recorded, so a forged call can't grant a subscription.
 */
export async function POST(request: NextRequest) {
  let tranId = "";
  try {
    const type = request.headers.get("content-type") ?? "";
    if (type.includes("application/json")) {
      const body = (await request.json()) as { tran_id?: unknown };
      tranId = String(body.tran_id ?? "");
    } else {
      const form = await request.formData();
      tranId = String(form.get("tran_id") ?? "");
    }
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (!/^FN\d{18}$/.test(tranId)) return NextResponse.json({ ok: false }, { status: 400 });

  try {
    const result = await settleCheckout(tranId);
    return NextResponse.json({ ok: true, status: result.status });
  } catch (e) {
    console.error("PayWay callback", tranId, e);
    // 500 lets ABA retry; polling from the app will also pick it up.
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
