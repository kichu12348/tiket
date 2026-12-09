import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import { sqlClient } from "@db";
import { createDrain, type Drain } from "./drain.service";
import {
  createEventChangeNotifier,
  startListener,
  type ListenerHandle,
  type WorkDrains,
} from "./listener.service";
import {
  INBOX_BATCH_SIZE,
  INBOX_DRAIN_MAX_ATTEMPTS,
  processInbox,
} from "./payment-lifecycle.service";
import { REFUND_BATCH_SIZE, processRefunds } from "./refund.service";
import {
  DELIVERY_BATCH_SIZE,
  processDeliveries,
} from "./notifications.service";

const LISTEN_RETRY_MS = 10_000;

export function createWorkDrains(log: FastifyBaseLogger): WorkDrains {
  const onError = (name: string, error: unknown) =>
    log.error({ err: error, drain: name }, "background drain failed");
  return {
    inbox: createDrain({
      name: "inbox",
      batchSize: INBOX_BATCH_SIZE,
      work: () => processInbox({ maxAttempts: INBOX_DRAIN_MAX_ATTEMPTS }),
      onError,
    }),
    refunds: createDrain({
      name: "refunds",
      batchSize: REFUND_BATCH_SIZE,
      work: () => processRefunds({ onlyRequested: true }),
      onError,
    }),
    deliveries: createDrain({
      name: "deliveries",
      batchSize: DELIVERY_BATCH_SIZE,
      work: processDeliveries,
      onError,
    }),
  };
}

/**
 * Starts the event-driven workers: one Postgres LISTEN connection that wakes
 * the drains when rows are queued and tells dashboards when an event changed.
 * If the first connection attempt fails it retries every ten seconds. The
 * sweep route covers any gap in the meantime.
 */
export function startWorkers(app: FastifyInstance) {
  const log = app.log;
  const drains = createWorkDrains(log);
  const notifier = createEventChangeNotifier({
    onError: (error) =>
      log.error({ err: error }, "failed to publish event change"),
  });
  let listener: ListenerHandle | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  const connect = async () => {
    retryTimer = null;
    if (closed) return;
    try {
      listener = await startListener({
        listen: (channel, onNotify, onListen) =>
          sqlClient.listen(channel, onNotify, onListen),
        drains,
        notifier,
      });
      log.info("background workers listening");
    } catch (error) {
      log.error({ err: error }, "listener failed to start, retrying");
      retryTimer = setTimeout(() => void connect(), LISTEN_RETRY_MS);
      retryTimer.unref();
    }
  };
  void connect();

  app.addHook("onClose", async () => {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    for (const drain of Object.values<Drain>(drains)) drain.stop();
    await Promise.all(
      Object.values<Drain>(drains).map((drain) => drain.idle()),
    );
    if (listener) await listener.stop();
    else notifier.stop();
  });

  return { drains, notifier };
}
