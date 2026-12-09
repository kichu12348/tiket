import db from "@db";
import {
  coupons,
  events,
  eventBlacklist,
  orderItems,
  orders,
  tickets,
  ticketTypes,
} from "@db/schema";
import type { Database, Transaction } from "../db/types";
import { and, eq, gt, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { HttpError } from "../utils/errors";

export async function lockEvent(tx: Transaction, eventId: string) {
  const [event] = await tx
    .select()
    .from(events)
    .where(eq(events.id, eventId))
    .for("update");
  if (!event) throw new HttpError(404, "Event not found.");
  return event;
}
/** Postgres channel carrying the id of an event whose data changed. */
export const EVENT_CHANGED_CHANNEL = "tiket_event_changed";

/**
 * Announces that an event changed. The notification is queued inside the
 * transaction, so Postgres delivers it only after COMMIT and drops it on
 * ROLLBACK. The listener (listener.service.ts) bumps the Redis version counter
 * and tells connected websocket clients.
 */
export async function emitEvent(
  tx: Transaction,
  eventId: string,
  _type: string,
): Promise<void> {
  await tx.execute(sql`select pg_notify(${EVENT_CHANGED_CHANNEL}, ${eventId})`);
}

/** True when a gateway order may exist for this order, so a late payment could still arrive. */
function mayHaveGatewayOrder(order: typeof orders.$inferSelect) {
  return (
    Boolean(order.paymentIntentId) ||
    order.initializationState === "creating" ||
    order.initializationState === "uncertain"
  );
}
export async function releaseHold(
  tx: Transaction,
  order: typeof orders.$inferSelect,
  status: "expired" | "cancelled" = "cancelled",
) {
  if (order.reservationState !== "held") return;

  // Orders that never reached the gateway can vanish. Anything that may have a
  // gateway order is kept, so a payment that arrives late can still be matched.
  if (order.paymentStatus === "pending" && !mayHaveGatewayOrder(order)) {
    await tx.delete(orderItems).where(eq(orderItems.orderId, order.id));
    await tx.delete(tickets).where(eq(tickets.orderId, order.id));
    await tx.delete(orders).where(eq(orders.id, order.id));
    await emitEvent(tx, order.eventId, "availability.changed");
    return;
  }

  await tx
    .update(orders)
    .set({
      reservationState: "released",
      registrationStatus: status,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, order.id));
  await tx
    .update(tickets)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(and(eq(tickets.orderId, order.id), eq(tickets.status, "pending")));
  await emitEvent(tx, order.eventId, "availability.changed");
}
const LIVE_TICKET_STATUSES = [
  "pending",
  "pending_approval",
  "active",
  "used",
] as const;

/**
 * Decides whether a paid order whose hold already ended can still be honoured.
 * Call it inside a transaction that holds the event lock. `order` must be the
 * released row as it was before the payment was recorded.
 *
 * Only orders that lost their seat by expiry or a failed attempt qualify. An
 * order the buyer cancelled is refunded instead.
 */
export async function canConfirmLateOrder(
  tx: Transaction,
  event: typeof events.$inferSelect,
  order: typeof orders.$inferSelect,
): Promise<boolean> {
  if (event.status !== "published" || event.endDate <= new Date()) return false;
  if (order.reservationState !== "released") return false;
  if (
    order.registrationStatus !== "expired" &&
    order.paymentStatus !== "failed"
  )
    return false;

  const orderTickets = await tx
    .select({ ticketTypeId: tickets.ticketTypeId, status: tickets.status })
    .from(tickets)
    .where(eq(tickets.orderId, order.id));
  if (
    orderTickets.length === 0 ||
    orderTickets.some((ticket) => ticket.status !== "cancelled")
  )
    return false;

  const [other] = await tx
    .select({ id: tickets.id })
    .from(tickets)
    .where(
      and(
        eq(tickets.eventId, event.id),
        eq(tickets.userId, order.userId),
        inArray(tickets.status, [...LIVE_TICKET_STATUSES]),
        ne(tickets.orderId, order.id),
      ),
    )
    .limit(1);
  if (other) return false;

  const requested = new Map<string, number>();
  for (const ticket of orderTickets)
    requested.set(
      ticket.ticketTypeId,
      (requested.get(ticket.ticketTypeId) ?? 0) + 1,
    );
  const allTiers = await tx
    .select()
    .from(ticketTypes)
    .where(eq(ticketTypes.eventId, event.id));
  try {
    assertCapacity(
      event.capacity,
      await allocatedByTier(tx, event.id),
      requested,
      allTiers,
      event.overbookingLimit ?? 0,
    );
  } catch (error) {
    if (error instanceof HttpError) return false;
    throw error;
  }

  if (order.couponId) {
    const [coupon] = await tx
      .select()
      .from(coupons)
      .where(eq(coupons.id, order.couponId));
    if (coupon && coupon.maxUses !== null) {
      const [usage] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(orders)
        .where(
          and(
            eq(orders.couponId, coupon.id),
            or(
              eq(orders.reservationState, "confirmed"),
              and(
                eq(orders.reservationState, "held"),
                gt(orders.expiresAt, sql`now()`),
              ),
            ),
          ),
        );
      if (Number(usage?.count ?? 0) >= coupon.maxUses) return false;
    }
  }
  return true;
}
export async function expireHolds(tx: Transaction, eventId: string) {
  const expired = await tx
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.eventId, eventId),
        eq(orders.reservationState, "held"),
        lte(orders.expiresAt, sql`now()`),
      ),
    );
  for (const order of expired) await releaseHold(tx, order, "expired");
}
export async function allocatedByTier(tx: Transaction, eventId: string) {
  const rows = await tx
    .select({ tierId: tickets.ticketTypeId, count: sql<number>`count(*)::int` })
    .from(tickets)
    .innerJoin(orders, eq(tickets.orderId, orders.id))
    .where(
      and(
        eq(tickets.eventId, eventId),
        or(
          and(
            eq(orders.reservationState, "confirmed"),
            inArray(tickets.status, ["active", "used", "pending_approval"]),
          ),
          and(
            eq(orders.reservationState, "held"),
            gt(orders.expiresAt, sql`now()`),
            eq(tickets.status, "pending"),
          ),
        ),
      ),
    )
    .groupBy(tickets.ticketTypeId);
  return new Map(rows.map((row) => [row.tierId, Number(row.count)]));
}
export async function assertNotBlacklisted(
  tx: Database,
  event: { id: string; organizationId: string },
  user: { id: string; email: string },
) {
  const emailLower = user.email.toLowerCase().trim();
  const domain = emailLower.includes("@")
    ? "@" + emailLower.split("@")[1]?.toLowerCase()
    : "";

  const matchConditions = [
    eq(eventBlacklist.targetUserId, user.id),
    eq(sql`lower(${eventBlacklist.pattern})`, emailLower),
  ];
  if (domain) {
    matchConditions.push(eq(sql`lower(${eventBlacklist.pattern})`, domain));
  }

  const matches = await tx
    .select({ id: eventBlacklist.id })
    .from(eventBlacklist)
    .where(
      and(
        eq(eventBlacklist.organizationId, event.organizationId),
        or(
          eq(eventBlacklist.eventId, event.id),
          isNull(eventBlacklist.eventId),
        ),
        or(...matchConditions),
      ),
    )
    .limit(1);

  if (matches.length > 0) {
    throw new HttpError(
      403,
      "You are restricted from registering for this event.",
    );
  }
}

export function assertCapacity(
  eventCapacity: number | null,
  allocated: Map<string, number>,
  requested: Map<string, number>,
  tiers: {
    id: string;
    quantityLimit: number | null;
    poolName?: string | null;
    poolCapacity?: number | null;
  }[],
  overbookingLimit = 0,
) {
  const used = [...allocated.values()].reduce((a, b) => a + b, 0);
  const wanted = [...requested.values()].reduce((a, b) => a + b, 0);
  const maxCapacity =
    eventCapacity !== null ? eventCapacity + overbookingLimit : null;
  if (maxCapacity !== null && used + wanted > maxCapacity)
    throw new HttpError(409, "Event is sold out.");

  const poolTotals = new Map<
    string,
    { capacity: number; totalAllocated: number; totalRequested: number }
  >();

  for (const tier of tiers) {
    if (
      tier.poolName &&
      tier.poolCapacity !== null &&
      tier.poolCapacity !== undefined
    ) {
      const existing = poolTotals.get(tier.poolName) || {
        capacity: tier.poolCapacity,
        totalAllocated: 0,
        totalRequested: 0,
      };
      existing.totalAllocated += allocated.get(tier.id) || 0;
      existing.totalRequested += requested.get(tier.id) || 0;
      poolTotals.set(tier.poolName, existing);
    }
  }

  for (const [, pool] of poolTotals) {
    if (
      pool.totalRequested > 0 &&
      pool.totalAllocated + pool.totalRequested > pool.capacity
    ) {
      throw new HttpError(409, "Selected category pool is sold out.");
    }
  }

  for (const tier of tiers)
    if (
      tier.quantityLimit !== null &&
      (allocated.get(tier.id) || 0) + (requested.get(tier.id) || 0) >
        tier.quantityLimit
    )
      throw new HttpError(
        409,
        "Not enough tickets remain in the selected tier.",
      );
}
export async function validateCoupon(
  tx: Transaction,
  eventId: string,
  code?: string,
) {
  if (!code) return undefined;
  const [coupon] = await tx
    .select()
    .from(coupons)
    .where(
      and(
        eq(coupons.eventId, eventId),
        eq(coupons.code, code.trim().toUpperCase()),
      ),
    );
  const now = new Date();
  if (
    !coupon ||
    !coupon.isActive ||
    (coupon.startsAt && coupon.startsAt > now) ||
    (coupon.endsAt && coupon.endsAt <= now)
  )
    throw new HttpError(400, "Code is invalid or expired.");
  const [usage] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .where(
      and(
        eq(orders.couponId, coupon.id),
        or(
          eq(orders.reservationState, "confirmed"),
          and(
            eq(orders.reservationState, "held"),
            gt(orders.expiresAt, sql`now()`),
          ),
        ),
      ),
    );
  if (coupon.maxUses !== null && Number(usage?.count || 0) >= coupon.maxUses)
    throw new HttpError(409, "Code usage limit reached.");
  return coupon;
}
/** True when at least one code can still be redeemed right now: active, inside its window and under its use limit. */
export async function hasUsableCoupons(tx: Transaction, eventId: string) {
  const now = new Date();
  const candidates = await tx
    .select()
    .from(coupons)
    .where(
      and(
        eq(coupons.eventId, eventId),
        eq(coupons.isActive, true),
        or(isNull(coupons.startsAt), lte(coupons.startsAt, now)),
        or(isNull(coupons.endsAt), gt(coupons.endsAt, now)),
      ),
    );
  for (const coupon of candidates) {
    if (coupon.maxUses === null) return true;
    const [usage] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(orders)
      .where(
        and(
          eq(orders.couponId, coupon.id),
          or(
            eq(orders.reservationState, "confirmed"),
            and(
              eq(orders.reservationState, "held"),
              gt(orders.expiresAt, sql`now()`),
            ),
          ),
        ),
      );
    if (Number(usage?.count || 0) < coupon.maxUses) return true;
  }
  return false;
}
/** Releases expired holds for up to `limit` events and returns how many events it processed. */
export async function cleanupExpiredHolds(limit = 100): Promise<number> {
  const candidates = await db
    .selectDistinct({ eventId: orders.eventId })
    .from(orders)
    .where(
      and(
        eq(orders.reservationState, "held"),
        lte(orders.expiresAt, sql`now()`),
      ),
    )
    .limit(limit);
  for (const { eventId } of candidates)
    await db.transaction(async (tx) => {
      await lockEvent(tx, eventId);
      await expireHolds(tx, eventId);
    });
  return candidates.length;
}
