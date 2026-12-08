import db from "@db";
import { orders, tickets, ticketTypes, orderItems } from "@db/schema";
import { and, desc, eq, gt, or, sql } from "drizzle-orm";
import { HttpError } from "../utils/errors";
import { fromPaise } from "../utils/money";
import type { FastifyRequest, FastifyReply } from "fastify";
import {
  assertGuestEmailAllowed,
  findOrCreateGuestUser,
  type GuestIdentity,
} from "../services/guest-checkout.service";
import { assertRateLimit } from "../services/rate-limit.service";
import { resolveOrderUserId, signOrderToken } from "../utils/order-token";
import {
  createCheckout,
  quoteCheckout,
  initializeGatewayOrder,
  checkoutStatus,
  cancelCheckout,
  commandKey,
  type CheckoutBody,
} from "../services/checkout.service";

type CreateOrderBody = CheckoutBody & { guest?: GuestIdentity };

export async function checkRegistrationEmail(
  request: FastifyRequest<{ Body: { eventId: string; email: string } }>,
  reply: FastifyReply,
) {
  await assertRateLimit(
    `rate:check-email:${request.ip}`,
    60,
    60,
    "Too many attempts. Please wait a minute and try again.",
  );
  await assertGuestEmailAllowed(request.body.eventId, request.body.email);
  return reply.send({ ok: true });
}

/**
 * A logged in buyer orders as themselves. Otherwise the visitor is a guest: the
 * order is attached to the account for their email (created if new). No login
 * session is issued; they follow the order with a token scoped to it.
 */
async function resolveBuyer(
  request: FastifyRequest<{ Body: CreateOrderBody }>,
): Promise<{ userId: string; isGuest: boolean }> {
  const guest = request.body.guest;
  if (request.headers.authorization) {
    try {
      await request.jwtVerify();
      return { userId: (request.user as { id: string }).id, isGuest: false };
    } catch (err) {
      if (!guest) throw err;
    }
  } else if (!guest) {
    await request.jwtVerify();
  }
  await assertRateLimit(`rate:guest-order:${request.ip}`, 30, 600);
  const user = await findOrCreateGuestUser(guest!);
  return { userId: user.id, isGuest: true };
}

export async function createOrder(
  request: FastifyRequest<{ Body: CreateOrderBody }>,
  reply: FastifyReply,
) {
  const { userId, isGuest } = await resolveBuyer(request);
  // The guest identity only picks the account; it is not part of the checkout.
  const { guest, ...checkoutBody } = request.body;
  void guest;
  const order = await createCheckout(
    checkoutBody,
    userId,
    commandKey(request.headers["idempotency-key"]),
  );

  let razorpayOrderPayload: {
    id: string;
    amount: number;
    currency: string;
    keyId: string;
  } | null = null;

  if (order.totalPaise > 0) {
    if (order.paymentProvider === "razorpay") {
      await initializeGatewayOrder(order.id);
    }
    const [refreshed] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, order.id));
    const keyId = process.env.RAZORPAY_KEY_ID;
    if (!refreshed?.paymentIntentId || !keyId) {
      throw new HttpError(500, "Payment gateway failed to initialize");
    }
    razorpayOrderPayload = {
      id: refreshed.paymentIntentId,
      amount: refreshed.totalPaise,
      currency: refreshed.currency,
      keyId,
    };
  }

  const [ticket] = await db
    .select({ id: tickets.id })
    .from(tickets)
    .where(eq(tickets.orderId, order.id))
    .limit(1);

  const items = await db
    .select({ discountPaise: orderItems.discountPaise })
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  const totalDiscountPaise = items.reduce(
    (sum, item) => sum + (item.discountPaise || 0),
    0,
  );
  const discountAmount = fromPaise(totalDiscountPaise);

  let status: "pending" | "completed" | "pending_approval" = "pending";
  if (order.totalPaise === 0) {
    status =
      order.registrationStatus === "pending_approval"
        ? "pending_approval"
        : "completed";
  } else if (order.paymentStatus === "success") {
    status =
      order.registrationStatus === "pending_approval"
        ? "pending_approval"
        : "completed";
  } else {
    status = "pending";
  }

  return reply.status(201).send({
    order: {
      id: order.id,
      eventId: order.eventId,
      status,
      totalAmount: order.totalAmount,
      discountAmount,
    },
    ticketId: ticket?.id ?? null,
    razorpayOrder: razorpayOrderPayload,
    orderToken: isGuest
      ? signOrderToken({ userId, orderId: order.id })
      : undefined,
  });
}

export async function quoteOrder(
  request: FastifyRequest<{ Body: CheckoutBody }>,
) {
  let userId: string | null = null;
  if (request.headers.authorization) {
    try {
      await request.jwtVerify();
      userId = (request.user as { id: string }).id;
    } catch {
      userId = null;
    }
  }
  return quoteCheckout(request.body, userId);
}

export async function getOrder(
  request: FastifyRequest<{ Params: { orderId: string } }>,
) {
  const param = request.params.orderId;
  const userId = await resolveOrderUserId(request, param);

  const [activeOrder] = await db
    .select({
      id: orders.id,
      eventId: orders.eventId,
      totalAmount: orders.totalAmount,
      totalPaise: orders.totalPaise,
      registrationStatus: orders.registrationStatus,
      paymentStatus: orders.paymentStatus,
      reservationState: orders.reservationState,
    })
    .from(orders)
    .where(
      and(
        eq(orders.userId, userId),
        or(eq(orders.eventId, param), eq(orders.id, param)),
        or(
          eq(orders.reservationState, "confirmed"),
          and(
            eq(orders.reservationState, "held"),
            gt(orders.expiresAt, sql`now()`),
          ),
        ),
      ),
    )
    .orderBy(desc(orders.createdAt))
    .limit(1);

  if (activeOrder) {
    const orderTickets = await db
      .select({
        ticketId: tickets.id,
        ticketTypeName: ticketTypes.name,
        status: tickets.status,
        userId: tickets.userId,
      })
      .from(tickets)
      .innerJoin(ticketTypes, eq(tickets.ticketTypeId, ticketTypes.id))
      .where(eq(tickets.orderId, activeOrder.id))
      .orderBy(tickets.createdAt, tickets.id);
    const [ticketWithTier] = orderTickets;

    let status: "pending" | "completed" | "pending_approval" = "pending";
    if (activeOrder.totalPaise === 0) {
      status =
        activeOrder.registrationStatus === "pending_approval"
          ? "pending_approval"
          : "completed";
    } else if (activeOrder.paymentStatus === "success") {
      status =
        activeOrder.registrationStatus === "pending_approval"
          ? "pending_approval"
          : "completed";
    } else {
      status = "pending";
    }

    return {
      hasActiveOrder: true,
      order: {
        id: activeOrder.id,
        status,
        totalAmount: activeOrder.totalAmount,
        ticketId: ticketWithTier?.ticketId ?? null,
        ticketTypeName: ticketWithTier?.ticketTypeName ?? null,
        passes: status === "completed"
          ? orderTickets
            .filter((ticket) => ticket.userId === userId && (ticket.status === "active" || ticket.status === "used"))
            .map(({ ticketId, ticketTypeName }) => ({ ticketId, ticketTypeName }))
          : [],
      },
    };
  }

  return {
    hasActiveOrder: false,
    order: null,
  };
}
export async function abandonOrder(
  request: FastifyRequest<{ Params: { orderId: string } }>,
) {
  const userId = await resolveOrderUserId(request, request.params.orderId);
  return cancelCheckout(request.params.orderId, userId);
}

export async function resumeOrder(
  request: FastifyRequest<{ Params: { key: string } }>,
) {
  await request.jwtVerify();
  const userId = (request.user as { id: string }).id;
  const [order] = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.userId, userId),
        eq(orders.idempotencyKey, commandKey(request.params.key)),
      ),
    );
  if (!order) throw new HttpError(404, "Order not found.");
  return checkoutStatus(order.id, userId);
}
