import { z } from "zod";
import type { AvailabilityTier } from "@/types/commerce";

export const ticketSelectionSearchSchema = z.object({
  t: z.string().optional(),
  ticketTypeId: z.string().optional(),
  ticket_id: z.string().optional(),
});

export type TicketSelectionSearch = z.infer<typeof ticketSelectionSearchSchema>;

type SelectableTier = Pick<
  AvailabilityTier,
  | "isHidden"
  | "isClosed"
  | "isSoldOut"
  | "saleStart"
  | "saleEnd"
  | "salesStart"
  | "salesEnd"
> & { remaining?: number | null };

export function getTicketStatus(tier: SelectableTier, now: number) {
  const start = tier.salesStart ?? tier.saleStart;
  const end = tier.salesEnd ?? tier.saleEnd;
  if (tier.isClosed || (end && Date.parse(end) <= now)) return "Sales Closed";
  if (start && Date.parse(start) > now) return "Coming Soon";
  if (tier.isSoldOut || (tier.remaining != null && tier.remaining <= 0))
    return "Sold Out";
  return null;
}

export function isTicketSelectable(tier: SelectableTier, now: number) {
  return !tier.isHidden && getTicketStatus(tier, now) === null;
}
