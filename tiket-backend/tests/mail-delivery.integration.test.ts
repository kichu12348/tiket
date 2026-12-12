import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { count, eq } from "drizzle-orm";
import db from "../src/db";
import {
  DELIVERY_PRIORITY,
  deliveryJobs,
  emailBodies,
  emailLogs,
  events,
  users,
} from "../src/db/schema";
import { buildApp } from "../src/app";
import * as mailService from "../src/services/mail.service";
import { storeCompiledBody } from "../src/services/email-body.service";
import {
  DELIVERY_RETRY_DELAY_MS,
  MAX_DELIVERY_ATTEMPTS,
  processDeliveries,
} from "../src/services/notifications.service";
import { BATCH_INSERT_CHUNK } from "../src/controllers/email.controller";
import type { DeliveryResult } from "../src/services/mail.service";
import type { RouteOutcome } from "../src/mail/router";

const integration =
  process.env.RUN_INTEGRATION === "1" ? describe : describe.skip;

integration("mail delivery against PostgreSQL", () => {
  const app = buildApp();
  let owner: string;
  let eventId: string;
  let bodyId: string;

  beforeAll(async () => {
    const target = new URL(process.env.DATABASE_URL!);
    if (
      !["127.0.0.1", "localhost"].includes(target.hostname) ||
      !target.pathname.includes("evaluation")
    )
      throw new Error("Integration tests require a local evaluation database.");
    process.env.NODE_ENV = "test";
    await app.ready();
    const [user] = await db
      .insert(users)
      .values({ name: "owner", email: `${randomUUID()}@example.test`, slug: randomUUID() })
      .returning();
    owner = user!.id;
    const [event] = await db
      .insert(events)
      .values({
        title: "Mail fixture",
        organizationId: owner,
        slug: randomUUID(),
        status: "published",
        capacity: 10,
        startDate: new Date(Date.now() + 86400000),
        endDate: new Date(Date.now() + 172800000),
        timezone: "Asia/Kolkata",
      })
      .returning();
    eventId = event!.id;
    bodyId = (
      await storeCompiledBody(db, {
        html: "<p>Hello {{attendee.name}}</p>",
        variables: ["attendee.name"],
      })
    ).id;
  });

  afterEach(async () => {
    spyOn(mailService, "sendMail").mockRestore();
    await db.delete(deliveryJobs).where(eq(deliveryJobs.eventId, eventId));
    await db.delete(emailLogs).where(eq(emailLogs.eventId, eventId));
  });

  afterAll(async () => {
    await app.close();
  });

  async function queueJob(
    recipient: string,
    overrides: Partial<typeof deliveryJobs.$inferInsert> = {},
  ) {
    const key = `test:${randomUUID()}`;
    await db.insert(deliveryJobs).values({
      key,
      eventId,
      payload: {
        recipientEmail: recipient,
        subject: "Hello",
        bodyId,
        vars: { "attendee.name": recipient },
        templateType: "confirmation",
      },
      ...overrides,
    });
    return key;
  }

  function mailWillReturn(outcome: RouteOutcome) {
    const calls: { to: string; body: string }[] = [];
    spyOn(mailService, "sendMail").mockImplementation((async (message) => {
      calls.push({ to: message.recipientEmail, body: message.body });
      return { outcome, viaOrganizer: false } satisfies DeliveryResult;
    }) as typeof mailService.sendMail);
    return calls;
  }

  const job = async (key: string) =>
    (await db.select().from(deliveryJobs).where(eq(deliveryJobs.key, key)))[0]!;

  test("transactional mail goes before default and bulk mail", async () => {
    await queueJob("bulk@example.test", { priority: DELIVERY_PRIORITY.bulk });
    await queueJob("default@example.test", { priority: DELIVERY_PRIORITY.default });
    await queueJob("transactional@example.test", {
      priority: DELIVERY_PRIORITY.transactional,
    });
    const calls = mailWillReturn({ kind: "sent", providerId: "brevo-free" });
    const result = await processDeliveries();
    expect(result.processed).toBe(3);
    expect(calls.map((call) => call.to)).toEqual([
      "transactional@example.test",
      "default@example.test",
      "bulk@example.test",
    ]);
  });

  test("a job waits for its run_after time", async () => {
    const later = await queueJob("later@example.test", {
      runAfter: new Date(Date.now() + 60 * 60_000),
    });
    const now = await queueJob("now@example.test");
    const calls = mailWillReturn({ kind: "sent", providerId: "brevo-free" });
    await processDeliveries();
    expect(calls.map((call) => call.to)).toEqual(["now@example.test"]);
    expect((await job(later)).status).toBe("queued");
    expect((await job(now)).status).toBe("sent");
  });

  test("a sent email logs its body, its values and the provider", async () => {
    const key = await queueJob("asha@example.test");
    const calls = mailWillReturn({
      kind: "sent",
      providerId: "sender-free",
      providerMessageId: "m-1",
    });
    await processDeliveries();
    expect(calls[0]?.body).toContain("<p>Hello asha@example.test</p>");
    expect(calls[0]?.body).toContain("/api/emails/track/");
    expect(calls[0]?.body).not.toContain("{{");

    const sent = await job(key);
    expect(sent.status).toBe("sent");
    expect(sent.providerId).toBe("sender-free");

    const [log] = await db.select().from(emailLogs).where(eq(emailLogs.eventId, eventId));
    expect(log).toMatchObject({
      bodyId,
      vars: { "attendee.name": "asha@example.test" },
      providerId: "sender-free",
      status: "sent",
      templateType: "confirmation",
    });
  });

  test("when every provider is full the job is deferred, then sent after the reset", async () => {
    const key = await queueJob("waits@example.test");
    const reset = new Date(Date.now() + 5 * 60 * 60_000);
    mailWillReturn({ kind: "deferred", runAfter: reset });
    await processDeliveries();

    const deferred = await job(key);
    expect(deferred.status).toBe("queued");
    expect(deferred.attempts).toBe(0);
    expect(deferred.runAfter.getTime()).toBe(reset.getTime());
    expect(await db.select().from(emailLogs).where(eq(emailLogs.eventId, eventId))).toHaveLength(0);

    // The sweep that runs before the reset leaves it alone.
    spyOn(mailService, "sendMail").mockRestore();
    const early = mailWillReturn({ kind: "sent", providerId: "brevo-free" });
    expect((await processDeliveries()).processed).toBe(0);
    expect(early).toHaveLength(0);

    // After the reset the next sweep sends it.
    await db
      .update(deliveryJobs)
      .set({ runAfter: new Date(Date.now() - 1000) })
      .where(eq(deliveryJobs.key, key));
    await processDeliveries();
    expect(early.map((call) => call.to)).toEqual(["waits@example.test"]);
    expect((await job(key)).status).toBe("sent");
  });

  test("a job that every provider fails is retried later and fails after five tries", async () => {
    const key = await queueJob("flaky@example.test");
    mailWillReturn({ kind: "retry", error: "brevo: down" });

    for (let attempt = 1; attempt < MAX_DELIVERY_ATTEMPTS; attempt++) {
      const before = Date.now();
      await processDeliveries();
      const retried = await job(key);
      expect(retried.status).toBe("queued");
      expect(retried.attempts).toBe(attempt);
      expect(retried.runAfter.getTime()).toBeGreaterThanOrEqual(before + DELIVERY_RETRY_DELAY_MS);
      // Skip the wait.
      await db
        .update(deliveryJobs)
        .set({ runAfter: new Date(Date.now() - 1000) })
        .where(eq(deliveryJobs.key, key));
    }

    await processDeliveries();
    const failed = await job(key);
    expect(failed.status).toBe("failed");
    expect(failed.error).toBe("brevo: down");
    const [log] = await db.select().from(emailLogs).where(eq(emailLogs.eventId, eventId));
    expect(log?.status).toBe("failed");
    // The organizer never sees the provider's own error text.
    expect(log?.errorMessage).not.toContain("brevo");
  });

  test("a rejected message fails at once and an uncertain one is never retried", async () => {
    const rejected = await queueJob("bad@example.test");
    mailWillReturn({ kind: "rejected", providerId: "brevo-free", error: "bad address" });
    await processDeliveries();
    expect((await job(rejected)).status).toBe("failed");

    spyOn(mailService, "sendMail").mockRestore();
    const uncertain = await queueJob("maybe@example.test");
    mailWillReturn({ kind: "uncertain", providerId: "brevo-free", error: "timeout" });
    await processDeliveries();
    const maybe = await job(uncertain);
    expect(maybe.status).toBe("uncertain");
    expect(maybe.providerId).toBe("brevo-free");

    spyOn(mailService, "sendMail").mockRestore();
    const calls = mailWillReturn({ kind: "sent", providerId: "brevo-free" });
    expect((await processDeliveries()).processed).toBe(0);
    expect(calls).toHaveLength(0);
  });

  test("a job whose body is missing fails instead of sending", async () => {
    const key = await queueJob("nobody@example.test", {
      payload: {
        recipientEmail: "nobody@example.test",
        subject: "Hello",
        bodyId: randomUUID(),
        vars: {},
      },
    });
    const calls = mailWillReturn({ kind: "sent", providerId: "brevo-free" });
    await processDeliveries();
    expect(calls).toHaveLength(0);
    expect((await job(key)).status).toBe("failed");
  });

  test("a batch send stores one body and inserts jobs in chunks", async () => {
    const total = BATCH_INSERT_CHUNK * 2 + 1;
    const emails = Array.from({ length: total }, (_, i) => `guest${i}@example.test`);
    const chunkSizes: number[] = [];
    const original = db.insert.bind(db);
    const insertSpy = spyOn(db, "insert").mockImplementation(((table: unknown) => {
      const builder = original(table as never);
      if (table !== deliveryJobs) return builder;
      const values = builder.values.bind(builder);
      (builder as { values: unknown }).values = (rows: unknown) => {
        chunkSizes.push(Array.isArray(rows) ? rows.length : 1);
        return values(rows as never);
      };
      return builder;
    }) as unknown as typeof db.insert);

    const bodiesBefore = (await db.select({ n: count() }).from(emailBodies))[0]!.n;
    try {
      const response = await app.inject({
        method: "POST",
        url: `/api/emails/events/${eventId}/send-batch`,
        headers: { authorization: `Bearer ${app.jwt.sign({ id: owner })}` },
        payload: {
          targetGroup: "custom",
          customEmails: emails,
          subject: "Hi {{attendee.name}}",
          body: "<p>Hello {{attendee.name}}</p>",
        },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().queuedCount).toBe(total);
    } finally {
      insertSpy.mockRestore();
    }

    expect(chunkSizes).toEqual([BATCH_INSERT_CHUNK, BATCH_INSERT_CHUNK, 1]);
    const jobs = await db.select().from(deliveryJobs).where(eq(deliveryJobs.eventId, eventId));
    expect(jobs).toHaveLength(total);
    expect(new Set(jobs.map((row) => row.payload.bodyId)).size).toBe(1);
    expect(jobs.every((row) => row.priority === DELIVERY_PRIORITY.bulk)).toBe(true);
    const sample = jobs.find((row) => row.payload.recipientEmail === "guest7@example.test");
    expect(sample?.payload.vars).toEqual({ "attendee.name": "guest7" });
    expect(sample?.payload.subject).toBe("Hi guest7");
    // The body is stored once for the whole send. The same HTML may already exist, so at most one new row.
    const bodiesAfter = (await db.select({ n: count() }).from(emailBodies))[0]!.n;
    expect(bodiesAfter - bodiesBefore).toBeLessThanOrEqual(1);
  });
});
