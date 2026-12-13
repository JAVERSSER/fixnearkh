import "server-only";
import { createServiceClient } from "@fixnear/supabase/service";
import { checkTransaction, paywayConfig } from "./payway";

export type SettleResult =
  | { status: "paid"; paidUntil: string }
  | { status: "pending" }
  | { status: "failed"; error: string };

/**
 * Asks PayWay whether checkout `tranId` was paid and, if so, adds the months
 * through complete_subscription_checkout (0016). Safe to call many times: the
 * database counts each checkout once. Used by polling and by ABA's callback.
 */
export async function settleCheckout(tranId: string): Promise<SettleResult> {
  const cfg = paywayConfig();
  const service = createServiceClient();
  if (!cfg || !service) return { status: "failed", error: "ABA payments are not set up on this server." };

  const { data: co, error } = await service
    .from("subscription_checkouts")
    .select("tran_id, amount, currency, status, payment_id")
    .eq("tran_id", tranId)
    .maybeSingle();
  if (error) return { status: "failed", error: error.message };
  if (!co) return { status: "failed", error: "Payment not found." };
  if (co.status === "failed") return { status: "failed", error: "This payment didn't go through." };
  if (co.status === "paid") {
    const { data } = await service.rpc("complete_subscription_checkout", { p_tran_id: tranId, p_paid_amount: co.amount, p_apv: null });
    return { status: "paid", paidUntil: String(data) };
  }

  const tx = await checkTransaction(cfg, tranId);
  if (tx.state === "pending") return { status: "pending" };
  if (tx.state === "failed") {
    await service.from("subscription_checkouts").update({ status: "failed" }).eq("tran_id", tranId).eq("status", "pending");
    return { status: "failed", error: `ABA says the payment was ${tx.reason.toLowerCase()}.` };
  }
  if (tx.currency.toUpperCase() !== String(co.currency).toUpperCase()) {
    return { status: "failed", error: `Paid in ${tx.currency}, expected ${co.currency}.` };
  }

  const { data: paidUntil, error: rpcError } = await service.rpc("complete_subscription_checkout", {
    p_tran_id: tranId,
    p_paid_amount: tx.amount,
    p_apv: tx.apv,
  });
  if (rpcError) return { status: "failed", error: rpcError.message };
  return { status: "paid", paidUntil: String(paidUntil) };
}
