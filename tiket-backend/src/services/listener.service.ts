import type { Drain, TimerApi } from "./drain.service";
import { EVENT_CHANGED_CHANNEL } from "./inventory.service";
import { publishEventChange } from "./realtime.service";
import { bumpVersion } from "./version.service";

/** Postgres channel that says "rows are waiting". The payload names the queue. */
export const WORK_CHANNEL = "tiket_work";

export const WORK_KINDS = ["inbox", "refunds", "deliveries"] as const;
export type WorkKind = (typeof WORK_KINDS)[number];
export type WorkDrains = Record<WorkKind, Drain>;

export function isWorkKind(value: string): value is WorkKind {
  return (WORK_KINDS as readonly string[]).includes(value);
}

/** Starts the drain named by a `tiket_work` payload. Unknown payloads are ignored. */
export function routeWorkNotification(payload: string, drains: WorkDrains) {
  if (isWorkKind(payload)) drains[payload].trigger();
}

export interface ListenSubscription {
  unlisten: () => Promise<void>;
}

/** Same shape as Bun's `sql.listen`. */
export type ListenFn = (
  channel: string,
  onNotify: (payload: string) => void,
  onListen?: () => void,
) => Promise<ListenSubscription>;

export interface EventChangeNotifier {
  notify: (eventId: string) => void;
  stop: () => void;
}

export interface EventChangeNotifierOptions {
  /** Changes to one event inside this window produce a single update. */
  delayMs?: number;
  bump?: (eventId: string) => Promise<number>;
  publish?: (eventId: string, version: number) => Promise<void>;
  onError?: (error: unknown) => void;
  timers?: Pick<TimerApi, "set" | "clear">;
}

const defaultTimers: Pick<TimerApi, "set" | "clear"> = {
  set: (callback, delayMs) => {
    const handle = setTimeout(callback, delayMs);
    handle.unref();
    return handle;
  },
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Turns committed changes into one version bump and one websocket message per
 * event per window. Without batching, every committed change would make each
 * connected dashboard refetch immediately.
 */
export function createEventChangeNotifier(
  options: EventChangeNotifierOptions = {},
): EventChangeNotifier {
  const delayMs = options.delayMs ?? 250;
  const bump = options.bump ?? bumpVersion;
  const publish = options.publish ?? publishEventChange;
  const timers = options.timers ?? defaultTimers;
  const pending = new Set<string>();
  let handle: unknown = null;

  const flush = async () => {
    handle = null;
    const batch = [...pending];
    pending.clear();
    for (const eventId of batch) {
      try {
        await publish(eventId, await bump(eventId));
      } catch (error) {
        options.onError?.(error);
      }
    }
  };

  return {
    notify: (eventId) => {
      pending.add(eventId);
      if (handle !== null) return;
      handle = timers.set(() => {
        void flush();
      }, delayMs);
    },
    stop: () => {
      if (handle !== null) timers.clear(handle);
      handle = null;
      pending.clear();
    },
  };
}

export interface ListenerOptions {
  listen: ListenFn;
  drains: WorkDrains;
  notifier: EventChangeNotifier;
}

export interface ListenerHandle {
  stop: () => Promise<void>;
}

/**
 * Subscribes to the two Postgres channels. Bun reconnects a dropped listener
 * itself and calls `onListen` again, and each call starts every drain once so
 * work queued while the connection was down is not forgotten.
 */
export async function startListener(
  options: ListenerOptions,
): Promise<ListenerHandle> {
  const { listen, drains, notifier } = options;
  const subscriptions: ListenSubscription[] = [];
  subscriptions.push(
    await listen(
      WORK_CHANNEL,
      (payload) => routeWorkNotification(payload, drains),
      () => {
        for (const kind of WORK_KINDS) drains[kind].trigger();
      },
    ),
  );
  try {
    subscriptions.push(
      await listen(EVENT_CHANGED_CHANNEL, (eventId) =>
        notifier.notify(eventId),
      ),
    );
  } catch (error) {
    // Do not leave the first subscription behind when the second one fails.
    await Promise.allSettled(subscriptions.map((s) => s.unlisten()));
    throw error;
  }
  return {
    stop: async () => {
      notifier.stop();
      for (const subscription of subscriptions) await subscription.unlisten();
    },
  };
}
