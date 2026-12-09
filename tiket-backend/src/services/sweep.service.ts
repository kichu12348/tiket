import { cleanupExpiredHolds } from "./inventory.service";
import {
  INBOX_BATCH_SIZE,
  processInbox,
  reconcilePayments,
  type ReconcileResult,
} from "./payment-lifecycle.service";
import { REFUND_BATCH_SIZE, processRefunds } from "./refund.service";
import {
  DELIVERY_BATCH_SIZE,
  processDeliveries,
} from "./notifications.service";
import { runToCompletion, type JobResult } from "./drain.service";

const HOLD_BATCH_SIZE = 100;
const MAX_HOLD_ROUNDS = 20;

export interface SweepSummary {
  inbox: JobResult;
  reconcile: ReconcileResult;
  refunds: JobResult;
  deliveries: JobResult;
  /** Events whose expired holds were released. */
  holds: number;
  durationMs: number;
}

/**
 * One full catch-up pass over everything the event-driven workers might have
 * missed: lost notifications, retries that ran out of attempts, refunds with an
 * unknown outcome, payments whose webhook never arrived, and expired holds.
 * Steps run one after another to keep memory and database load low.
 */
export async function runSweep(): Promise<SweepSummary> {
  const startedAt = Date.now();

  // Webhooks first, so reconcile does not report payments a webhook already delivered.
  const inbox = await runToCompletion(() => processInbox(), INBOX_BATCH_SIZE);
  const reconcile = await reconcilePayments();

  // New requests, then one reconciling pass over refunds with an unknown outcome.
  const requested = await runToCompletion(
    () => processRefunds({ onlyRequested: true }),
    REFUND_BATCH_SIZE,
  );
  const unresolved = await processRefunds();
  const refunds: JobResult = {
    processed: requested.processed + unresolved.processed,
    failed: requested.failed + unresolved.failed,
  };

  const deliveries = await runToCompletion(
    processDeliveries,
    DELIVERY_BATCH_SIZE,
  );

  let holds = 0;
  for (let round = 0; round < MAX_HOLD_ROUNDS; round++) {
    const released = await cleanupExpiredHolds(HOLD_BATCH_SIZE);
    holds += released;
    if (released < HOLD_BATCH_SIZE) break;
  }

  return {
    inbox,
    reconcile,
    refunds,
    deliveries,
    holds,
    durationMs: Date.now() - startedAt,
  };
}
