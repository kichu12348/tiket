import { afterAll, describe, expect, test } from "bun:test";
import { compileMailConfig, type CompiledProvider } from "../src/mail/define";
import { createMailQuota, type MailQuota } from "../src/mail/quota";
import { createRouter } from "../src/mail/router";
import type {
  MailMessage,
  MailProviderPlugin,
  QuotaLimit,
  SendResult,
} from "../src/mail/types";
import { closeRedisClient, getRedisClient } from "../src/utils/redis";

const message: MailMessage = {
  to: { email: "guest@example.test" },
  subject: "Hello",
  html: "<p>Hi</p>",
};

const NOW = new Date("2026-12-12T10:00:00Z");

interface Script {
  results: SendResult[];
  calls: number;
}

/** A compiled provider whose answers come from `script.results`, the last one repeating. */
function provider(
  id: string,
  limits: QuotaLimit[],
  script: Script,
): CompiledProvider {
  const plugin: MailProviderPlugin = {
    id,
    adapter: "fetch",
    configured: true,
    from: { email: "no-reply@tiket.test" },
    limits,
    send: async () => {
      const result =
        script.results[Math.min(script.calls, script.results.length - 1)];
      script.calls++;
      return result ?? { status: "sent" };
    },
  };
  const [compiled] = compileMailConfig(
    { timeoutMs: 1000, providers: [plugin] },
    { production: false },
  ).providers;
  if (!compiled) throw new Error("provider did not compile");
  return compiled;
}

function script(...results: SendResult[]): Script {
  return { results, calls: 0 };
}

const DAY: QuotaLimit = { max: 2, per: "day", timeZone: "Asia/Kolkata" };

/** Counts in memory, with the same rules as the Redis scripts. */
function memoryQuota() {
  const counts = new Map<string, number>();
  const key = (p: CompiledProvider, now: Date) =>
    p.limits.map((entry) => `${p.id}:${entry.limit.per}:${entry.windowKey(now)}`);
  const quota: MailQuota = {
    async reserve(p, now) {
      const keys = key(p, now);
      if (keys.some((k, i) => (counts.get(k) ?? 0) >= (p.limits[i]?.limit.max ?? 0))) {
        return false;
      }
      for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
      return true;
    },
    async refund(p, now) {
      for (const k of key(p, now)) counts.set(k, Math.max((counts.get(k) ?? 0) - 1, 0));
    },
    async markExhausted(p, now) {
      const entry = p.limits[0];
      const k = key(p, now)[0];
      if (entry && k) counts.set(k, entry.limit.max);
    },
  };
  return { quota, counts };
}

function routerFor(providers: CompiledProvider[], quota: MailQuota) {
  return createRouter({ providers, quota, now: () => NOW });
}

describe("router", () => {
  test("the first provider with room sends", async () => {
    const { quota } = memoryQuota();
    const brevo = script({ status: "sent", providerMessageId: "b1" });
    const sender = script({ status: "sent" });
    const outcome = await routerFor(
      [provider("brevo", [DAY], brevo), provider("sender", [], sender)],
      quota,
    ).send(message);
    expect(outcome).toEqual({ kind: "sent", providerId: "brevo", providerMessageId: "b1" });
    expect(sender.calls).toBe(0);
  });

  test("a full first provider hands over to the second", async () => {
    const { quota } = memoryQuota();
    const brevo = script({ status: "sent" });
    const sender = script({ status: "sent" });
    const router = routerFor(
      [provider("brevo", [DAY], brevo), provider("sender", [], sender)],
      quota,
    );
    await router.send(message);
    await router.send(message);
    const third = await router.send(message);
    expect(brevo.calls).toBe(2);
    expect(sender.calls).toBe(1);
    expect(third).toMatchObject({ kind: "sent", providerId: "sender" });
  });

  test("a provider that says it is full is skipped for the rest of the window", async () => {
    const { quota } = memoryQuota();
    const brevo = script({ status: "quota_exhausted" });
    const sender = script({ status: "sent" });
    const router = routerFor(
      [provider("brevo", [{ ...DAY, max: 300 }], brevo), provider("sender", [], sender)],
      quota,
    );
    expect(await router.send(message)).toMatchObject({ kind: "sent", providerId: "sender" });
    expect(await router.send(message)).toMatchObject({ kind: "sent", providerId: "sender" });
    expect(brevo.calls).toBe(1);
  });

  test("when every provider is full the message waits for the first reset", async () => {
    const { quota } = memoryQuota();
    const small: QuotaLimit = { max: 1, per: "day", timeZone: "Asia/Kolkata" };
    const month: QuotaLimit = { max: 1, per: "month", timeZone: "UTC" };
    const router = routerFor(
      [
        provider("brevo", [small], script({ status: "sent" })),
        provider("sender", [month], script({ status: "sent" })),
      ],
      quota,
    );
    await router.send(message);
    await router.send(message);
    const outcome = await router.send(message);
    expect(outcome.kind).toBe("deferred");
    if (outcome.kind !== "deferred") return;
    // 10:00 UTC on 12 December is 15:30 in Kolkata, so the day resets at 18:30 UTC.
    expect(outcome.runAfter.toISOString()).toBe("2026-12-12T18:30:00.000Z");
  });

  test("a provider error moves on and gives the reserved message back", async () => {
    const { quota, counts } = memoryQuota();
    const brevo = script({ status: "provider_error", error: "401" });
    const sender = script({ status: "sent" });
    const outcome = await routerFor(
      [provider("brevo", [DAY], brevo), provider("sender", [], sender)],
      quota,
    ).send(message);
    expect(outcome).toMatchObject({ kind: "sent", providerId: "sender" });
    expect([...counts.values()]).toEqual([0]);
  });

  test("when every provider errors the job is retried", async () => {
    const { quota } = memoryQuota();
    const outcome = await routerFor(
      [
        provider("brevo", [], script({ status: "provider_error", error: "down" })),
        provider("sender", [], script({ status: "provider_error", error: "also down" })),
      ],
      quota,
    ).send(message);
    expect(outcome).toEqual({ kind: "retry", error: "brevo: down" });
  });

  test("an error on one provider and a full second one is a retry, not a deferral", async () => {
    const { quota } = memoryQuota();
    const outcome = await routerFor(
      [
        provider("brevo", [], script({ status: "provider_error", error: "down" })),
        provider("sender", [], script({ status: "quota_exhausted" })),
      ],
      quota,
    ).send(message);
    expect(outcome.kind).toBe("retry");
  });

  test("a rejected message stops the walk", async () => {
    const { quota } = memoryQuota();
    const sender = script({ status: "sent" });
    const outcome = await routerFor(
      [
        provider("brevo", [], script({ status: "rejected", error: "bad address" })),
        provider("sender", [], sender),
      ],
      quota,
    ).send(message);
    expect(outcome).toEqual({ kind: "rejected", providerId: "brevo", error: "bad address" });
    expect(sender.calls).toBe(0);
  });

  test("an uncertain send stops the walk and keeps its reservation", async () => {
    const { quota, counts } = memoryQuota();
    const sender = script({ status: "sent" });
    const outcome = await routerFor(
      [
        provider("brevo", [DAY], script({ status: "uncertain", error: "timeout" })),
        provider("sender", [], sender),
      ],
      quota,
    ).send(message);
    expect(outcome).toEqual({ kind: "uncertain", providerId: "brevo", error: "timeout" });
    expect(sender.calls).toBe(0);
    expect([...counts.values()]).toEqual([1]);
  });
});

describe("redis quota counters", () => {
  const redis = getRedisClient();
  const quota = createMailQuota(() => redis);
  const run = `${Date.now()}`;
  const keys: string[] = [];

  function counterProvider(name: string, limits: QuotaLimit[]) {
    const id = `q-${run}-${name}`;
    const compiled = provider(id, limits, script({ status: "sent" }));
    for (const entry of compiled.limits) {
      keys.push(`mailquota:${id}:${entry.limit.per}:${entry.windowKey(NOW)}`);
    }
    return compiled;
  }

  afterAll(async () => {
    if (keys.length > 0) await redis.send("DEL", keys);
    closeRedisClient();
  });

  test("reserve counts up to max and then refuses without counting", async () => {
    const p = counterProvider("max", [{ max: 3, per: "day", timeZone: "UTC" }]);
    expect(await quota.reserve(p, NOW)).toBe(true);
    expect(await quota.reserve(p, NOW)).toBe(true);
    expect(await quota.reserve(p, NOW)).toBe(true);
    expect(await quota.reserve(p, NOW)).toBe(false);
    expect(await quota.reserve(p, NOW)).toBe(false);
    const key = `mailquota:${p.id}:day:2026-12-12`;
    expect(await redis.get(key)).toBe("3");
  });

  test("refund gives one message back and never goes below zero", async () => {
    const p = counterProvider("refund", [{ max: 2, per: "day", timeZone: "UTC" }]);
    await quota.reserve(p, NOW);
    await quota.reserve(p, NOW);
    expect(await quota.reserve(p, NOW)).toBe(false);
    await quota.refund(p, NOW);
    expect(await quota.reserve(p, NOW)).toBe(true);
    await quota.refund(p, NOW);
    await quota.refund(p, NOW);
    await quota.refund(p, NOW);
    expect(await redis.get(`mailquota:${p.id}:day:2026-12-12`)).toBe("0");
  });

  test("a new window starts from zero", async () => {
    const p = counterProvider("window", [{ max: 1, per: "day", timeZone: "UTC" }]);
    expect(await quota.reserve(p, NOW)).toBe(true);
    expect(await quota.reserve(p, NOW)).toBe(false);
    const tomorrow = new Date("2026-12-13T00:00:01Z");
    keys.push(`mailquota:${p.id}:day:2026-12-13`);
    expect(await quota.reserve(p, tomorrow)).toBe(true);
  });

  test("a provider with a day and a month limit needs room in both", async () => {
    const p = counterProvider("both", [
      { max: 5, per: "day", timeZone: "UTC" },
      { max: 2, per: "month", timeZone: "UTC" },
    ]);
    expect(await quota.reserve(p, NOW)).toBe(true);
    expect(await quota.reserve(p, NOW)).toBe(true);
    expect(await quota.reserve(p, NOW)).toBe(false);
    // The refused reserve must not have used a day slot.
    expect(await redis.get(`mailquota:${p.id}:day:2026-12-12`)).toBe("2");
  });

  test("counters expire after their window", async () => {
    const p = counterProvider("ttl", [{ max: 3, per: "day", timeZone: "Asia/Kolkata" }]);
    await quota.reserve(p, NOW);
    const ttl = Number(
      await redis.send("TTL", [`mailquota:${p.id}:day:2026-12-12`]),
    );
    // 8.5 hours to the reset plus one day of margin.
    expect(ttl).toBeGreaterThan(8 * 3600 + 24 * 3600);
    expect(ttl).toBeLessThanOrEqual(8.5 * 3600 + 24 * 3600);
  });

  test("markExhausted fills the day window so the provider is skipped", async () => {
    const p = counterProvider("full", [{ max: 300, per: "day", timeZone: "UTC" }]);
    await quota.markExhausted(p, NOW);
    expect(await quota.reserve(p, NOW)).toBe(false);
    expect(await redis.get(`mailquota:${p.id}:day:2026-12-12`)).toBe("300");
  });

  test("a provider with no limits always has room", async () => {
    const p = counterProvider("none", []);
    expect(await quota.reserve(p, NOW)).toBe(true);
  });

  test("an unreachable Redis lets the send through", async () => {
    const down = createMailQuota(() => ({
      send: () => Promise.reject(new Error("connection refused")),
    }));
    const p = counterProvider("down", [{ max: 1, per: "day", timeZone: "UTC" }]);
    const warn = console.warn;
    console.warn = () => {};
    try {
      expect(await down.reserve(p, NOW)).toBe(true);
      await down.refund(p, NOW);
      await down.markExhausted(p, NOW);
    } finally {
      console.warn = warn;
    }
  });
});
