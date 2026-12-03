import { z } from "zod";
import type { AvailabilityTier } from "@/types/commerce";

export const CHECKOUT_TICKET_LIMIT = 20;

const ticketCartSchema = z
  .array(
    z.object({
      ticketTypeId: z.string().uuid().transform((id) => id.toLowerCase()),
      quantity: z.number().int().min(1).max(CHECKOUT_TICKET_LIMIT),
    }),
  )
  .min(1)
  .max(CHECKOUT_TICKET_LIMIT)
  .refine(
    (cart) =>
      new Set(cart.map((item) => item.ticketTypeId)).size ===
        cart.length &&
      cart.reduce((total, item) => total + item.quantity, 0) <=
        CHECKOUT_TICKET_LIMIT,
  );

export type TicketCart = z.infer<typeof ticketCartSchema>;

export const ticketSelectionSearchSchema = z.object({
  t: z.string().optional(),
  ticketTypeId: z.string().optional(),
  ticket_id: z.string().optional(),
  cart: z
    .union([
      z.string(),
      ticketCartSchema.transform((cart) => JSON.stringify(cart)),
    ])
    .optional()
    .catch(""),
});

export type TicketSelectionSearch = z.infer<typeof ticketSelectionSearchSchema>;

export function parseTicketCart(value: string): TicketCart | null {
  try {
    const result = ticketCartSchema.safeParse(JSON.parse(value));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

type SelectableTier = Pick<
  AvailabilityTier,
  | "isHidden"
  | "isClosed"
  | "isSoldOut"
  | "maxPerUser"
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

export function getTicketLimit(tier: SelectableTier, now: number) {
  if (tier.isHidden || getTicketStatus(tier, now)) return 0;
  return Math.min(
    tier.maxPerUser ?? Infinity,
    tier.remaining ?? Infinity,
    CHECKOUT_TICKET_LIMIT,
  );
}

export function getOrderLimit(
  maxPerUser?: number | null,
  remaining?: number | null,
) {
  return Math.min(
    maxPerUser ?? Infinity,
    remaining ?? Infinity,
    CHECKOUT_TICKET_LIMIT,
  );
}
