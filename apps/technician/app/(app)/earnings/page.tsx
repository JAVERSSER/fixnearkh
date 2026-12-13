import { DiscountsOwedCard } from "@/components/discounts-owed-card";
import { Earnings } from "@/components/earnings";
import { AbaPaymentsCard } from "@/components/subscription/aba-payments-card";
import { TechnicianShell } from "@/components/technician-shell";
import { getCurrentTechnician, getEarningsSummary, getMyAbaPayments, getMyDiscountsOwed, getMySubscription } from "@/lib/data";

export const metadata = { title: "Earnings" };

export default async function EarningsPage() {
  const [me, earnings, subscription, abaPayments, owed] = await Promise.all([getCurrentTechnician(), getEarningsSummary(), getMySubscription(), getMyAbaPayments(), getMyDiscountsOwed()]);
  return (
    <TechnicianShell name={me.name} title="Earnings">
      <Earnings
        earnings={earnings}
        subscriptionCard={
          <>
            {owed && <DiscountsOwedCard data={owed} />}
            {subscription.known && <AbaPaymentsCard paidUntil={subscription.paidUntil} payments={abaPayments} />}
          </>
        }
      />
    </TechnicianShell>
  );
}
