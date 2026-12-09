import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { RedisClient } from "bun";
import { PgDialect } from "drizzle-orm/pg-core";
import { buildApp } from "../src/app";
import {
  isAuthorizedSweep,
  SWEEP_LOCK_KEY,
} from "../src/controllers/internal.controller";
import type { events, orders } from "../src/db/schema";
import type { Transaction } from "../src/db/types";
import {
  createDrain,
  runToCompletion,
  type JobResult,
  type TimerApi,
} from "../src/services/drain.service";
import {
  canConfirmLateOrder,
  EVENT_CHANGED_CHANNEL,
  emitEvent,
  releaseHold,
} from "../src/services/inventory.service";
import {
  createEventChangeNotifier,
  routeWorkNotification,
  startListener,
  WORK_CHANNEL,
  WORK_KINDS,
  type ListenFn,
  type WorkDrains,
} from "../src/services/listener.service";
import {
  nextReconcileAt,
  RECONCILE_GAPS_MS,
} from "../src/services/payment-lifecycle.service";
import * as sweepService from "../src/services/sweep.service";
import { bumpVersion, getVersion } from "../src/services/version.service";
import { setTestRedisClient } from "../src/utils/redis";

/** Timers that only fire when the test says so. */
function manualTimers() {
  const scheduled: { id: number; callback: () => void; delayMs: number }[] = [];
  let nextId = 1;
  const timers: TimerApi = {
    set: (callback, delayMs) => {
      const id = nextId++;
      scheduled.push({ id, callback, delayMs });
      return id;
    },
    clear: (handle) => {
      const index = scheduled.findIndex((timer) => timer.id === handle);
      if (index >= 0) scheduled.splice(index, 1);
    },
  };
  return {
    timers,
    scheduled,
    fireNext: () => scheduled.shift()?.callback(),
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("createDrain", () => {
  test("runs work once per trigger burst and never twice at once", async () => {
    let active = 0;
    let maxActive = 0;
    let runs = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const drain = createDrain({
      name: "t",
      batchSize: 10,
      work: async () => {
        runs += 1;
        active += 1;
        maxActive = Math.max(maxActive, active);
        if (runs === 1) await gate;
        active -= 1;
        return { processed: 0, failed: 0 };
      },
    });
    drain.trigger();
    drain.trigger();
    drain.trigger();
    release();
    await drain.idle();
    // The first run, plus one rerun for all triggers that arrived meanwhile.
    expect(runs).toBe(2);
    expect(maxActive).toBe(1);
  });

  test("keeps going while batches come back full, then stops", async () => {
    const batches = [10, 10, 3];
    let calls = 0;
    const drain = createDrain({
      name: "t",
      batchSize: 10,
      work: async () => ({ processed: batches[calls++] ?? 0, failed: 0 }),
    });
    drain.trigger();
    await drain.idle();
    expect(calls).toBe(3);
  });

  test("does not spin on a full batch where every row failed", async () => {
    const { timers, scheduled } = manualTimers();
    let calls = 0;
    const drain = createDrain({
      name: "t",
      batchSize: 5,
      timers,
      work: async () => {
        calls += 1;
        return { processed: 5, failed: 5 };
      },
    });
    drain.trigger();
    await drain.idle();
    expect(calls).toBe(1);
    expect(scheduled).toHaveLength(1);
  });

  test("retries with growing delays, one timer at a time, and resets after success", async () => {
    const { timers, scheduled, fireNext } = manualTimers();
    const fail: JobResult = { processed: 1, failed: 1 };
    const ok: JobResult = { processed: 1, failed: 0 };
    const results = [fail, fail, fail, fail, ok, fail];
    let calls = 0;
    const drain = createDrain({
      name: "t",
      batchSize: 100,
      timers,
      retryDelaysMs: [5, 30, 120],
      work: async () => results[calls++]!,
    });
    drain.trigger();
    await drain.idle();
    expect(scheduled.map((t) => t.delayMs)).toEqual([5]);
    // Another failing run while a retry is pending does not add a second timer.
    drain.trigger();
    await drain.idle();
    expect(scheduled.map((t) => t.delayMs)).toEqual([5]);
    fireNext();
    await drain.idle();
    expect(scheduled.map((t) => t.delayMs)).toEqual([30]);
    fireNext();
    await drain.idle();
    expect(scheduled.map((t) => t.delayMs)).toEqual([120]);
    // A clean run clears the retry and resets the delay sequence.
    fireNext();
    await drain.idle();
    expect(scheduled).toHaveLength(0);
    drain.trigger();
    await drain.idle();
    expect(scheduled.map((t) => t.delayMs)).toEqual([5]);
  });

  test("reports errors, schedules a retry, and stays usable", async () => {
    const { timers, scheduled } = manualTimers();
    const errors: string[] = [];
    let fail = true;
    const drain = createDrain({
      name: "inbox",
      batchSize: 10,
      timers,
      onError: (name) => errors.push(name),
      work: async () => {
        if (fail) throw new Error("db down");
        return { processed: 0, failed: 0 };
      },
    });
    drain.trigger();
    await drain.idle();
    expect(errors).toEqual(["inbox"]);
    expect(scheduled).toHaveLength(1);
    fail = false;
    drain.trigger();
    await drain.idle();
    expect(scheduled).toHaveLength(0);
  });

  test("stop cancels the retry and ignores later triggers", async () => {
    const { timers, scheduled } = manualTimers();
    let calls = 0;
    const drain = createDrain({
      name: "t",
      batchSize: 10,
      timers,
      work: async () => {
        calls += 1;
        return { processed: 1, failed: 1 };
      },
    });
    drain.trigger();
    await drain.idle();
    expect(scheduled).toHaveLength(1);
    drain.stop();
    expect(scheduled).toHaveLength(0);
    drain.trigger();
    await drain.idle();
    expect(calls).toBe(1);
  });
});

describe("runToCompletion", () => {
  test("loops until a short batch and adds up the counts", async () => {
    const batches: JobResult[] = [
      { processed: 4, failed: 1 },
      { processed: 4, failed: 0 },
      { processed: 2, failed: 0 },
    ];
    let calls = 0;
    const total = await runToCompletion(async () => batches[calls++]!, 4);
    expect(calls).toBe(3);
    expect(total).toEqual({ processed: 10, failed: 1 });
  });

  test("stops at the round limit and when a full batch made no progress", async () => {
    let calls = 0;
    await runToCompletion(
      async () => {
        calls += 1;
        return { processed: 4, failed: 0 };
      },
      4,
      3,
    );
    expect(calls).toBe(3);
    calls = 0;
    await runToCompletion(async () => {
      calls += 1;
      return { processed: 4, failed: 4 };
    }, 4);
    expect(calls).toBe(1);
  });
});

function fakeDrains() {
  const triggered: string[] = [];
  const drains = Object.fromEntries(
    WORK_KINDS.map((kind) => [
      kind,
      {
        trigger: () => triggered.push(kind),
        idle: async () => {},
        stop: () => {},
      },
    ]),
  ) as unknown as WorkDrains;
  return { drains, triggered };
}

describe("listener", () => {
  test("routes a work notification to the matching drain and ignores unknown ones", () => {
    const { drains, triggered } = fakeDrains();
    routeWorkNotification("refunds", drains);
    routeWorkNotification("deliveries", drains);
    routeWorkNotification("something-else", drains);
    expect(triggered).toEqual(["refunds", "deliveries"]);
  });

  test("subscribes to both channels and wakes every drain whenever it (re)connects", async () => {
    const { drains, triggered } = fakeDrains();
    const handlers = new Map<
      string,
      { onNotify: (payload: string) => void; onListen?: () => void }
    >();
    const unlistened: string[] = [];
    const listen: ListenFn = async (channel, onNotify, onListen) => {
      handlers.set(channel, { onNotify, onListen });
      return { unlisten: async () => void unlistened.push(channel) };
    };
    const changed: string[] = [];
    const handle = await startListener({
      listen,
      drains,
      notifier: { notify: (id) => changed.push(id), stop: () => {} },
    });
    expect([...handlers.keys()].sort()).toEqual(
      [EVENT_CHANGED_CHANNEL, WORK_CHANNEL].sort(),
    );

    handlers.get(WORK_CHANNEL)!.onListen!();
    expect(triggered).toEqual([...WORK_KINDS]);

    handlers.get(WORK_CHANNEL)!.onNotify("inbox");
    handlers.get(EVENT_CHANGED_CHANNEL)!.onNotify("event-1");
    expect(triggered.at(-1)).toBe("inbox");
    expect(changed).toEqual(["event-1"]);

    await handle.stop();
    expect(unlistened.sort()).toEqual(
      [EVENT_CHANGED_CHANNEL, WORK_CHANNEL].sort(),
    );
  });

  test("releases the first subscription when the second one fails", async () => {
    const { drains } = fakeDrains();
    const unlistened: string[] = [];
    const listen: ListenFn = async (channel) => {
      if (channel === EVENT_CHANGED_CHANNEL) throw new Error("no connection");
      return { unlisten: async () => void unlistened.push(channel) };
    };
    await expect(
      startListener({
        listen,
        drains,
        notifier: { notify: () => {}, stop: () => {} },
      }),
    ).rejects.toThrow("no connection");
    expect(unlistened).toEqual([WORK_CHANNEL]);
  });
});

describe("event change notifier", () => {
  test("merges changes to one event inside the window into one update", async () => {
    const { timers, scheduled, fireNext } = manualTimers();
    const published: [string, number][] = [];
    const notifier = createEventChangeNotifier({
      timers,
      bump: async () => 7,
      publish: async (eventId, version) => {
        published.push([eventId, version]);
      },
    });
    notifier.notify("a");
    notifier.notify("a");
    notifier.notify("b");
    expect(scheduled).toHaveLength(1);
    fireNext();
    await tick();
    expect(published).toEqual([
      ["a", 7],
      ["b", 7],
    ]);
    // A later change starts a new window.
    notifier.notify("a");
    expect(scheduled).toHaveLength(1);
  });

  test("a failing publish is reported and does not block the others", async () => {
    const { timers, fireNext } = manualTimers();
    const published: string[] = [];
    const errors: unknown[] = [];
    const notifier = createEventChangeNotifier({
      timers,
      bump: async () => 1,
      publish: async (eventId) => {
        if (eventId === "bad") throw new Error("redis down");
        published.push(eventId);
      },
      onError: (error) => errors.push(error),
    });
    notifier.notify("bad");
    notifier.notify("good");
    fireNext();
    await tick();
    expect(published).toEqual(["good"]);
    expect(errors).toHaveLength(1);
  });

  test("stop drops pending changes", async () => {
    const { timers, scheduled } = manualTimers();
    const notifier = createEventChangeNotifier({ timers });
    notifier.notify("a");
    notifier.stop();
    expect(scheduled).toHaveLength(0);
  });
});

function fakeRedis(overrides: Record<string, unknown> = {}): RedisClient {
  const store = new Map<string, number>();
  const client = {
    incr: async (key: string) => {
      const value = (store.get(key) ?? 0) + 1;
      store.set(key, value);
      return value;
    },
    expire: async () => 1,
    get: async (key: string) =>
      store.has(key) ? String(store.get(key)) : null,
    ...overrides,
  };
  return client as unknown as RedisClient;
}

describe("version service", () => {
  afterEach(() => setTestRedisClient(null));

  test("counts up per event and reads back the current value", async () => {
    setTestRedisClient(fakeRedis());
    expect(await getVersion("e1")).toBe(0);
    expect(await bumpVersion("e1")).toBe(1);
    expect(await bumpVersion("e1")).toBe(2);
    expect(await bumpVersion("e2")).toBe(1);
    expect(await getVersion("e1")).toBe(2);
  });

  test("sets a 30 day expiry on the counter", async () => {
    const expiries: [string, number][] = [];
    setTestRedisClient(
      fakeRedis({
        expire: async (key: string, seconds: number) => {
          expiries.push([key, seconds]);
          return 1;
        },
      }),
    );
    await bumpVersion("e1");
    expect(expiries).toEqual([["tiket:ver:e1", 30 * 24 * 60 * 60]]);
  });

  test("reads and bumps as 0 when Redis fails", async () => {
    const boom = async () => {
      throw new Error("Connection closed");
    };
    setTestRedisClient(fakeRedis({ incr: boom, get: boom }));
    expect(await bumpVersion("e1")).toBe(0);
    expect(await getVersion("e1")).toBe(0);
  });
});

describe("reconcile schedule", () => {
  test("schedules five more checks after the first, then stops", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const gaps: number[] = [];
    for (let done = 1; done <= 5; done++) {
      const next = nextReconcileAt(done, now);
      expect(next).not.toBeNull();
      gaps.push(next!.getTime() - now.getTime());
    }
    expect(gaps).toEqual([...RECONCILE_GAPS_MS]);
    expect(nextReconcileAt(6, now)).toBeNull();
  });

  test("the schedule reaches past the 5 day late authorization window", () => {
    const hold = 12 * 60_000;
    const firstCheck = hold + 5 * 60_000;
    const total = RECONCILE_GAPS_MS.reduce((sum, gap) => sum + gap, firstCheck);
    expect(total).toBeGreaterThan(5 * 24 * 3_600_000);
  });
});

const dialect = new PgDialect();

function recordingTx() {
  const calls: string[] = [];
  const sqlTexts: { sql: string; params: unknown[] }[] = [];
  const tx = {
    execute: async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => {
      calls.push("execute");
      sqlTexts.push(dialect.sqlToQuery(query));
    },
    delete: () => ({
      where: async () => {
        calls.push("delete");
      },
    }),
    update: () => ({
      set: () => ({
        where: async () => {
          calls.push("update");
        },
      }),
    }),
  } as unknown as Transaction;
  return { tx, calls, sqlTexts };
}

const heldOrder = (overrides: Partial<typeof orders.$inferSelect> = {}) =>
  ({
    id: "order-1",
    eventId: "event-1",
    userId: "user-1",
    reservationState: "held",
    registrationStatus: "checkout",
    paymentStatus: "pending",
    paymentIntentId: null,
    initializationState: "new",
    couponId: null,
    ...overrides,
  }) as typeof orders.$inferSelect;

describe("emitEvent", () => {
  test("queues a notify with the event id instead of writing tables", async () => {
    const { tx, calls, sqlTexts } = recordingTx();
    await emitEvent(tx, "event-42", "availability.changed");
    expect(calls).toEqual(["execute"]);
    expect(sqlTexts[0]!.sql).toContain("pg_notify");
    expect(sqlTexts[0]!.params).toEqual([EVENT_CHANGED_CHANNEL, "event-42"]);
  });
});

describe("releaseHold", () => {
  test("deletes a hold that never reached the gateway", async () => {
    const { tx, calls } = recordingTx();
    await releaseHold(tx, heldOrder(), "expired");
    expect(calls.filter((c) => c === "delete")).toHaveLength(3);
    expect(calls).not.toContain("update");
    expect(calls.at(-1)).toBe("execute");
  });

  for (const overrides of [
    { paymentIntentId: "order_gw_1", initializationState: "ready" as const },
    { initializationState: "creating" as const },
    { initializationState: "uncertain" as const },
  ]) {
    test(`keeps a hold that may have a gateway order (${JSON.stringify(overrides)})`, async () => {
      const { tx, calls } = recordingTx();
      await releaseHold(tx, heldOrder(overrides), "expired");
      expect(calls).not.toContain("delete");
      expect(calls.filter((c) => c === "update")).toHaveLength(2);
    });
  }

  test("does nothing for an order that is no longer held", async () => {
    const { tx, calls } = recordingTx();
    await releaseHold(tx, heldOrder({ reservationState: "released" }));
    expect(calls).toEqual([]);
  });
});

describe("canConfirmLateOrder rejects without touching the database", () => {
  const event = (overrides: Partial<typeof events.$inferSelect> = {}) =>
    ({
      id: "event-1",
      status: "published",
      endDate: new Date(Date.now() + 86_400_000),
      capacity: null,
      overbookingLimit: 0,
      ...overrides,
    }) as typeof events.$inferSelect;
  const released = (overrides: Partial<typeof orders.$inferSelect> = {}) =>
    heldOrder({
      reservationState: "released",
      registrationStatus: "expired",
      ...overrides,
    });
  // Any database call would throw, which proves the early exits.
  const tx = {} as unknown as Transaction;

  test("event unpublished or already over", async () => {
    expect(
      await canConfirmLateOrder(tx, event({ status: "draft" }), released()),
    ).toBe(false);
    expect(
      await canConfirmLateOrder(
        tx,
        event({ endDate: new Date(Date.now() - 1000) }),
        released(),
      ),
    ).toBe(false);
  });

  test("order that is not released", async () => {
    expect(await canConfirmLateOrder(tx, event(), heldOrder())).toBe(false);
  });

  test("order the buyer cancelled", async () => {
    expect(
      await canConfirmLateOrder(
        tx,
        event(),
        released({ registrationStatus: "cancelled", paymentStatus: "pending" }),
      ),
    ).toBe(false);
  });
});

describe("sweep authorization", () => {
  test("accepts only the exact bearer secret", () => {
    expect(isAuthorizedSweep("Bearer s3cret", "s3cret")).toBe(true);
    expect(isAuthorizedSweep("Bearer s3cret ", "s3cret")).toBe(false);
    expect(isAuthorizedSweep("s3cret", "s3cret")).toBe(false);
    expect(isAuthorizedSweep("Bearer wrong", "s3cret")).toBe(false);
    expect(isAuthorizedSweep(undefined, "s3cret")).toBe(false);
  });
});

describe("POST /api/internal/sweep", () => {
  const originalSecret = process.env.CRON_SECRET;
  const summary: sweepService.SweepSummary = {
    inbox: { processed: 2, failed: 0 },
    reconcile: { processed: 1, failed: 0, recovered: 0 },
    refunds: { processed: 0, failed: 0 },
    deliveries: { processed: 3, failed: 0 },
    holds: 1,
    durationMs: 5,
  };
  let sweepSpy: ReturnType<typeof spyOn>;
  let locks: Map<string, string>;

  beforeEach(() => {
    process.env.CRON_SECRET = "cron-secret";
    sweepSpy = spyOn(sweepService, "runSweep").mockResolvedValue(summary);
    locks = new Map();
    setTestRedisClient(
      fakeRedis({
        send: async (command: string, args: string[]) => {
          if (command === "SET") {
            const [key, token] = args as [string, string];
            if (locks.has(key)) return null;
            locks.set(key, token);
            return "OK";
          }
          if (command === "EVAL") {
            const [, , key, token] = args as [string, string, string, string];
            if (locks.get(key) === token) locks.delete(key);
            return 1;
          }
          return null;
        },
      }),
    );
  });

  afterEach(() => {
    sweepSpy.mockRestore();
    setTestRedisClient(null);
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
  });

  const post = async (authorization?: string) => {
    const app = buildApp();
    try {
      return await app.inject({
        method: "POST",
        url: "/api/internal/sweep",
        headers: authorization ? { authorization } : {},
      });
    } finally {
      await app.close();
    }
  };

  test("503 when no secret is configured", async () => {
    delete process.env.CRON_SECRET;
    const response = await post("Bearer anything");
    expect(response.statusCode).toBe(503);
    expect(sweepSpy).not.toHaveBeenCalled();
  });

  test("401 without the right bearer token", async () => {
    expect((await post()).statusCode).toBe(401);
    expect((await post("Bearer nope")).statusCode).toBe(401);
    expect(sweepSpy).not.toHaveBeenCalled();
  });

  test("202 starts one sweep in the background and releases the lock after", async () => {
    const response = await post("Bearer cron-secret");
    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ status: "accepted" });
    expect(sweepSpy).toHaveBeenCalledTimes(1);
    await tick();
    expect(locks.has(SWEEP_LOCK_KEY)).toBe(false);
  });

  test("409 while another sweep holds the lock", async () => {
    locks.set(SWEEP_LOCK_KEY, "someone-else");
    const response = await post("Bearer cron-secret");
    expect(response.statusCode).toBe(409);
    expect(sweepSpy).not.toHaveBeenCalled();
  });

  test("releases the lock even when the sweep fails", async () => {
    sweepSpy.mockRejectedValue(new Error("boom"));
    const response = await post("Bearer cron-secret");
    expect(response.statusCode).toBe(202);
    await tick();
    await tick();
    expect(locks.has(SWEEP_LOCK_KEY)).toBe(false);
  });
});
