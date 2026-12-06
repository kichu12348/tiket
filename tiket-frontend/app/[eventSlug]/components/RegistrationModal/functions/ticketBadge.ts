import type { AvailabilityTier } from "@/types/commerce";

const LOW_STOCK_THRESHOLD = 5;

/** "N Left" when a selectable tier is nearly gone, otherwise nothing. */
export function getLowStockLabel(tier: Pick<AvailabilityTier, "remaining">) {
  const remaining = tier.remaining;
  return remaining != null && remaining > 0 && remaining <= LOW_STOCK_THRESHOLD
    ? `${remaining} Left`
    : null;
}