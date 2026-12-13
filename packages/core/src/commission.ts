/**
 * Commission maths. All arithmetic is done in integer cents to avoid
 * floating-point drift. The authoritative calculation runs server-side
 * against the active `commission_rules` row; clients never submit a
 * commission amount.
 */
export function toCents(usd: number): number {
  return Math.round(usd * 100);
}

export function splitCommission(serviceValueUsd: number, ratePercent: number) {
  if (ratePercent < 0 || ratePercent > 100) throw new RangeError("ratePercent must be 0–100");
  const total = toCents(serviceValueUsd);
  const platform = Math.round((total * ratePercent) / 100);
  return {
    serviceValue: total / 100,
    platformShare: platform / 100,
    technicianShare: (total - platform) / 100,
  };
}
