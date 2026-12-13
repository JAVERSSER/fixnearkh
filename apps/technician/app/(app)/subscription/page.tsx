import { SubscriptionCheckout } from "@/components/subscription/subscription-checkout";
import { TechnicianShell } from "@/components/technician-shell";
import { getCurrentTechnician, getMySubscription, getMySubscriptionPayments, getTechnicianPromotions } from "@/lib/data";
import { paywayConfig } from "@/lib/payway";

export const metadata = { title: "Subscription" };

export default async function SubscriptionPage() {
  const [me, subscription, payments, promotions] = await Promise.all([getCurrentTechnician(), getMySubscription(), getMySubscriptionPayments(), getTechnicianPromotions()]);
  return (
    <TechnicianShell name={me.name} title="Subscription">
      <SubscriptionCheckout paidUntil={subscription.paidUntil} payments={payments} enabled={paywayConfig() !== null} promotions={promotions} />
    </TechnicianShell>
  );
}
