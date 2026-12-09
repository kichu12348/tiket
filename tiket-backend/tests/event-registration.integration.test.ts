import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import db from "../src/db";
import {
  events,
  orderItems,
  orders,
  paymentAttempts,
  refunds,
  tickets,
  ticketTypes,
  users,
} from "../src/db/schema";
import { buildApp } from "../src/app";
import { getEventRegistration } from "../src/services/registration-info.service";

const integration =
  process.env.RUN_INTEGRATION === "1" ? describe : describe.skip;

integration("event registration against PostgreSQL", () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-for-unit";
  const app = buildApp();
  let owner = "";
  let alice = "";
  let bob = "";
  let eventId = "";
  let aliceOrderId = "";
  let aliceTicketId = "";

  beforeAll(async () => {
    await app.ready();
    const people = await db
      .insert(users)
      .values(
        ["owner", "alice", "bob"].map((name) => ({
          name,
          email: `${randomUUID()}@example.test`,
          slug: randomUUID(),
        })),
      )
      .returning();
    [owner, alice, bob] = people.map((p) => p.id) as [string, string, string];

    const [event] = await db
      .insert(events)
      .values({
        title: "Registration fixture",
        organizationId: owner,
        slug: randomUUID(),
        status: "published",
        startDate: new Date(Date.now() + 86400000),
        endDate: new Date(Date.now() + 172800000),
        timezone: "Asia/Kolkata",
        locationDetails: { name: "Hall A", address: "1 MG Road", city: "Kochi" },
      })
      .returning();
    eventId = event!.id;
    const [tier] = await db
      .insert(ticketTypes)
      .values({ eventId, name: "General", price: "1000.00" })
      .returning();

    const [order] = await db
      .insert(orders)
      .values({
        eventId,
        userId: alice,
        totalAmount: "1000.00",
        totalPaise: 100000,
        paymentStatus: "success",
        paymentProvider: "razorpay",
        paymentId: `pay_${randomUUID()}`,
        reservationState: "confirmed",
        registrationStatus: "confirmed",
        idempotencyKey: randomUUID(),
        requestHash: "x".repeat(64),
        pricingPolicy: {
          version: "test",
          ticketTaxBps: 0,
          platformFeeBps: 0,
          platformFeePaise: 0,
          feeTaxBps: 0,
        },
      })
      .returning();
    aliceOrderId = order!.id;
    const [ticket] = await db
      .insert(tickets)
      .values({
        orderId: aliceOrderId,
        ticketTypeId: tier!.id,
        userId: alice,
        eventId,
        qrCode: randomUUID(),
      })
      .returning();
    aliceTicketId = ticket!.id;
    await db.insert(orderItems).values({
      orderId: aliceOrderId,
      ticketId: aliceTicketId,
      ticketTypeId: tier!.id,
      name: "General",
      unitPricePaise: 100000,
      totalPaise: 100000,
      policy: {
        isRefundable: false,
        refundableUntil: null,
        isTransferable: false,
        maxTransfers: 0,
        passFeeToCustomer: true,
      },
    });
    await db.insert(paymentAttempts).values({
      id: `att_${randomUUID()}`,
      orderId: aliceOrderId,
      status: "captured",
      amountPaise: 100000,
    });
    await db.insert(refunds).values({
      orderId: aliceOrderId,
      commandKey: randomUUID(),
      requestHash: "y".repeat(64),
      paymentId: "pay_x",
      amountPaise: 25000,
      status: "processed",
      reason: "internal reason",
    });
  });

  afterAll(async () => {
    await app.close();
  });

  test("returns the buyer's own ticket, order, payment and refund", async () => {
    const result = await getEventRegistration(eventId, alice);
    expect(result?.status).toBe("confirmed");
    expect(result?.tickets.map((t) => t.id)).toEqual([aliceTicketId]);
    expect(result?.location.details?.address).toBe("1 MG Road");
    const o = result!.orders[0]!;
    expect(o.id).toBe(aliceOrderId);
    expect(o.paidAt).not.toBeNull();
    expect(o.totals.totalPaise).toBe(100000);
    expect(o.totals.refundedPaise).toBe(25000);
    expect(o.totals.netPaidPaise).toBe(75000);
  });

  test("another user sees nothing for the same event", async () => {
    expect(await getEventRegistration(eventId, bob)).toBeNull();
    expect(await getEventRegistration(eventId, owner)).toBeNull();
  });

  test("the route answers 404 to a stranger and 200 to the buyer", async () => {
    const get = (id: string) =>
      app.inject({
        method: "GET",
        url: `/api/tickets/event/${eventId}/registration`,
        headers: { authorization: `Bearer ${app.jwt.sign({ id })}` },
      });
    expect((await get(bob)).statusCode).toBe(404);
    const ok = await get(alice);
    expect(ok.statusCode).toBe(200);
    expect(ok.body).not.toContain("internal reason");
    expect(ok.body).not.toContain("organizerNetPaise");
  });
});
