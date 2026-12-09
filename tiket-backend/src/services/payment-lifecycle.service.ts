import db from "@db";
import { orders, paymentAttempts, tickets, webhookInbox } from "@db/schema";
import { and, eq, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import type { Transaction } from "../db/types";
import { HttpError } from "../utils/errors";
import {
  canConfirmLateOrder,
  emitEvent,
  lockEvent,
  releaseHold,
} from "./inventory.service";
import type { JobResult } from "./drain.service";
import {
  gateway,
  normalizeRazorpayWebhookPayload,
  type GatewayPayment,
  type NormalizedWebhookEvent,
} from "./gateway.service";
import { applyRefund, queueRefund } from "./refund.service";
import { fingerprint } from "./checkout.service";
import { enqueueOrderEmail } from "./notifications.service";

/**
 * Records a gateway payment against its order. Safe to call any number of times
 * for the same payment. Returns true only when this call attached a captured
 * payment to an order that had none, whether it confirmed the order or queued a
 * refund for it.
 */
export async function applyPayment(
  tx: Transaction,
  remote: GatewayPayment,
): Promise<boolean> {
  const [order] = await tx
    .select()
    .from(orders)
    .where(eq(orders.paymentIntentId, remote.order_id));
  if (!order)
    throw new HttpError(409, "Gateway order mapping is not available yet.");
  const event = await lockEvent(tx, order.eventId);
  const [current] = await tx
    .select()
    .from(orders)
    .where(eq(orders.id, order.id));
  if (
    !current ||
    (current.paymentProvider !== gateway().providerName &&
      current.paymentProvider !== "razorpay") ||
    remote.amount !== current.totalPaise ||
    remote.currency !== current.currency
  )
    throw new HttpError(409, "Payment does not match its order.");
  const [attempt] = await tx
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, remote.id));
  if (attempt && attempt.orderId !== order.id)
    throw new HttpError(409, "Payment is already attached to another order.");
  if (
    remote.status !== "captured" &&
    remote.status !== "failed" &&
    remote.status !== "authorized"
  )
    return false;
  if (attempt?.status === "captured" && remote.status !== "captured")
    return false;
  await tx
    .insert(paymentAttempts)
    .values({
      id: remote.id,
      orderId: current.id,
      amountPaise: remote.amount,
      status: remote.status,
    })
    .onConflictDoUpdate({
      target: paymentAttempts.id,
      set: { status: remote.status },
    });
  if (remote.status === "authorized") return false;
  if (remote.status === "failed") {
    if (!current.paymentId && current.paymentStatus === "pending") {
      await tx
        .update(orders)
        .set({ paymentStatus: "failed", updatedAt: new Date() })
        .where(eq(orders.id, current.id));
      await releaseHold(tx, current);
    }
    return false;
  }
  if (current.paymentId === remote.id) return false;
  if (current.paymentId) {
    await queueRefund(
      tx,
      current,
      `duplicate:${remote.id}`,
      {
        amountPaise: remote.amount,
        reason: "Duplicate captured payment",
        voidTicketIds: [],
      },
      null,
      remote.id,
    );
    return false;
  }
  await tx
    .update(orders)
    .set({
      paymentId: remote.id,
      paymentStatus: "success",
      updatedAt: new Date(),
    })
    .where(eq(orders.id, current.id));
  const [clock] = await tx
    .select({ now: sql<string>`now()` })
    .from(orders)
    .where(eq(orders.id, current.id));
  const eligible =
    current.reservationState === "held" &&
    current.expiresAt &&
    current.expiresAt > new Date(clock!.now) &&
    event.status === "published";
  if (!eligible) {
    // Release a hold that ended but was not swept yet. This keeps the order row
    // because it has a gateway order, so the payment can still be honoured.
    await releaseHold(tx, current, "expired");
    const released: typeof current =
      current.reservationState === "held"
        ? {
            ...current,
            reservationState: "released",
            registrationStatus: "expired",
          }
        : current;
    if (await canConfirmLateOrder(tx, event, released)) {
      // The buyer paid after the hold ended but the seats are still free.
      await tx
        .update(orders)
        .set({
          reservationState: "confirmed",
          registrationStatus: "confirmed",
          expiresAt: null,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, current.id));
      await tx
        .update(tickets)
        .set({ status: "active", updatedAt: new Date() })
        .where(
          and(eq(tickets.orderId, current.id), eq(tickets.status, "cancelled")),
        );
      await enqueueOrderEmail(tx, current.id, "confirmation");
      await emitEvent(tx, current.eventId, "payment.captured");
      return true;
    }
    await tx
      .update(orders)
      .set({
        registrationStatus: "refund_pending",
        reservationState: "released",
      })
      .where(eq(orders.id, current.id));
    await queueRefund(
      tx,
      { ...current, paymentId: remote.id },
      `late:${remote.id}`,
      {
        amountPaise: remote.amount,
        reason: "Payment arrived after the checkout reservation ended",
      },
      null,
      remote.id,
    );
    return true;
  }
  await tx
    .update(orders)
    .set({
      reservationState: "confirmed",
      registrationStatus: "confirmed",
      expiresAt: null,
    })
    .where(eq(orders.id, current.id));
  await tx
    .update(tickets)
    .set({ status: "active", updatedAt: new Date() })
    .where(and(eq(tickets.orderId, current.id), eq(tickets.status, "pending")));
  await enqueueOrderEmail(tx, current.id, "confirmation");
  await emitEvent(tx, current.eventId, "payment.captured");
  return true;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new HttpError(400, "Invalid gateway event payload.");
  return value as Record<string, unknown>;
}

export async function acceptWebhook(
  raw: Buffer,
  headersOrSignature: Record<string, string | string[] | undefined> | string,
  maybeEventId?: string,
) {
  const headers: Record<string, string | string[] | undefined> =
    typeof headersOrSignature === "string"
      ? {
          "x-razorpay-signature": headersOrSignature,
          "x-razorpay-event-id": maybeEventId,
        }
      : headersOrSignature;

  const { eventId, normalizedEvent } = gateway().verifyAndParseWebhook(
    raw,
    headers,
  );

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString("utf8"));
  } catch {
    throw new HttpError(400, "Malformed webhook JSON.");
  }
  const rawPayload = object(parsed);
  const payloadToStore = {
    ...rawPayload,
    _normalized: normalizedEvent,
  };

  await db
    .insert(webhookInbox)
    .values({ id: eventId, payload: payloadToStore })
    .onConflictDoNothing();

  const [stored] = await db
    .select()
    .from(webhookInbox)
    .where(eq(webhookInbox.id, eventId));

  if (!stored || fingerprint(stored.payload) !== fingerprint(payloadToStore))
    throw new HttpError(409, "Webhook ID conflicts with another payload.");
}

/** Rows handled per inbox run. A full batch tells the drain to run again. */
export const INBOX_BATCH_SIZE = 100;
/** A webhook-triggered run gives up on a row after this many failures; the sweep keeps trying. */
export const INBOX_DRAIN_MAX_ATTEMPTS = 5;

export interface ProcessInboxOptions {
  /** Skip rows that already failed this many times. Leave unset to retry everything. */
  maxAttempts?: number;
}

export async function processInbox(
  options: ProcessInboxOptions = {},
): Promise<JobResult> {
  const pending = await db
    .select({ id: webhookInbox.id })
    .from(webhookInbox)
    .where(
      options.maxAttempts === undefined
        ? isNull(webhookInbox.processedAt)
        : and(
            isNull(webhookInbox.processedAt),
            lt(webhookInbox.attempts, options.maxAttempts),
          ),
    )
    .orderBy(sql`${webhookInbox.lastAttemptAt} asc nulls first`)
    .limit(INBOX_BATCH_SIZE);

  let failed = 0;
  for (const { id } of pending) {
    try {
      await db.transaction(async (tx) => {
        const [entry] = await tx
          .select()
          .from(webhookInbox)
          .where(and(eq(webhookInbox.id, id), isNull(webhookInbox.processedAt)))
          .for("update", { skipLocked: true });
        if (!entry) return;

        const payloadObj = object(entry.payload);
        let normalized: NormalizedWebhookEvent;

        if (
          payloadObj._normalized &&
          typeof payloadObj._normalized === "object"
        ) {
          normalized = payloadObj._normalized as NormalizedWebhookEvent;
        } else if (
          payloadObj.normalized &&
          typeof payloadObj.normalized === "object"
        ) {
          normalized = payloadObj.normalized as NormalizedWebhookEvent;
        } else if (
          "kind" in payloadObj &&
          (payloadObj.kind === "payment" ||
            payloadObj.kind === "refund" ||
            payloadObj.kind === "ignored")
        ) {
          normalized = payloadObj as unknown as NormalizedWebhookEvent;
        } else {
          // Direct test fixture insertion or legacy row: normalize payload directly
          normalized = normalizeRazorpayWebhookPayload(payloadObj);
        }

        if (normalized.kind === "payment") {
          await applyPayment(tx, normalized.payment);
        } else if (normalized.kind === "refund") {
          const remote = normalized.refund;
          const [mapped] = await tx
            .select()
            .from(paymentAttempts)
            .where(eq(paymentAttempts.id, remote.payment_id));
          if (!mapped)
            throw new HttpError(
              409,
              "Refund arrived before its captured payment.",
            );
          const [order] = await tx
            .select()
            .from(orders)
            .where(eq(orders.id, mapped.orderId));
          await lockEvent(tx, order!.eventId);
          await applyRefund(tx, remote);
        }

        await tx
          .update(webhookInbox)
          .set({
            processedAt: new Date(),
            lastAttemptAt: new Date(),
            error: null,
            attempts: entry.attempts + 1,
          })
          .where(eq(webhookInbox.id, id));
      });
    } catch (error) {
      failed += 1;
      await db
        .update(webhookInbox)
        .set({
          lastAttemptAt: new Date(),
          attempts: sql`${webhookInbox.attempts} + 1`,
          error: error instanceof Error ? error.message : "Processing failed",
        })
        .where(eq(webhookInbox.id, id));
    }
  }
  return { processed: pending.length, failed };
}

/**
 * Waits, in milliseconds, between the backup checks of one unpaid order. The
 * first check is scheduled at checkout (5 minutes after the hold ends). These
 * gaps place the following ones about 1 hour, 6 hours, 24 hours, 3 days and 6
 * days after the order was created, which spans the 3 to 5 days a bank can take
 * to confirm a payment. After the last check the order is left alone.
 */
export const RECONCILE_GAPS_MS = [
  43 * 60_000,
  5 * 3_600_000,
  18 * 3_600_000,
  48 * 3_600_000,
  72 * 3_600_000,
] as const;

/** Time of the check that follows the `attemptsDone`-th one, or null when the schedule is exhausted. */
export function nextReconcileAt(
  attemptsDone: number,
  now = new Date(),
): Date | null {
  const gap = RECONCILE_GAPS_MS[attemptsDone - 1];
  return gap === undefined ? null : new Date(now.getTime() + gap);
}

/** Asks the gateway whether one order was paid. Returns true when a payment was newly applied. */
async function reconcileOrderPayment(
  order: typeof orders.$inferSelect,
): Promise<boolean> {
  let remoteId = order.paymentIntentId;
  if (!remoteId && order.initializationState !== "new") {
    const remote = await gateway().findOrder(order.id);
    if (
      remote &&
      remote.amount === order.totalPaise &&
      remote.currency === order.currency
    ) {
      remoteId = remote.id;
      await db
        .update(orders)
        .set({ paymentIntentId: remote.id, initializationState: "ready" })
        .where(eq(orders.id, order.id));
    }
  }
  if (!remoteId) return false;
  let recovered = false;
  for (const payment of await gateway().orderPayments(remoteId)) {
    if (await db.transaction((tx) => applyPayment(tx, payment)))
      recovered = true;
  }
  return recovered;
}

export interface ReconcileResult extends JobResult {
  /** Payments found here that no webhook delivered. A nonzero value means webhooks are failing. */
  recovered: number;
}

/**
 * Backup for lost webhooks. It only visits unpaid orders whose scheduled check
 * is due, and each order is checked at most six times in total. Refunds made in
 * the provider dashboard are not polled; their webhooks cover them.
 */
export async function reconcilePayments(): Promise<ReconcileResult> {
  const due = await db
    .select()
    .from(orders)
    .where(
      and(
        inArray(orders.paymentProvider, [gateway().providerName, "razorpay"]),
        isNull(orders.paymentId),
        isNotNull(orders.nextReconcileAt),
        lte(orders.nextReconcileAt, sql`now()`),
      ),
    )
    .orderBy(orders.nextReconcileAt)
    .limit(100);
  let recovered = 0;
  let failed = 0;
  for (const order of due) {
    // Schedule the next check before calling the gateway. A crash or a gateway
    // error then costs one check instead of causing a tight retry loop.
    const attempts = order.reconcileAttempts + 1;
    await db
      .update(orders)
      .set({
        reconcileAttempts: attempts,
        lastReconciledAt: new Date(),
        nextReconcileAt: nextReconcileAt(attempts),
      })
      .where(eq(orders.id, order.id));
    try {
      if (await reconcileOrderPayment(order)) recovered += 1;
    } catch {
      failed += 1;
    }
  }
  return { processed: due.length, failed, recovered };
}
