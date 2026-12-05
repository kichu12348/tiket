import type { TierBreakdownItem } from "@/types/attendee";

/** Number of distinct tones the stylesheet defines for tier segments. */
export const TIER_TONE_COUNT = 5;

export interface TierSegment {
  ticketTypeId: string;
  name: string;
  sold: number;
  /** 0 to 100, share of the bar this tier fills. */
  widthPercent: number;
  tone: number;
  isSoldOut: boolean;
}

/**
 * Splits the bar by ticket tier. With a capacity, the bar is the whole
 * capacity and unsold seats stay empty. Without one, it is the sold total.
 */
export function buildTierSegments(
  tiers: TierBreakdownItem[],
  capacity: number | null,
): TierSegment[] {
  const soldTotal = tiers.reduce((sum, tier) => sum + tier.sold, 0);
  const base = capacity && capacity > 0 ? Math.max(capacity, soldTotal) : soldTotal;

  return tiers.map((tier, index) => ({
    ticketTypeId: tier.ticketTypeId,
    name: tier.name,
    sold: tier.sold,
    widthPercent: base > 0 ? (tier.sold / base) * 100 : 0,
    tone: index % TIER_TONE_COUNT,
    isSoldOut:
      tier.capacity !== null && tier.capacity > 0 && tier.sold >= tier.capacity,
  }));
}
