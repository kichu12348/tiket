import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import db from "../src/db";
import {
  eventTeamMembers,
  eventRoles,
  events,
  orders,
  tickets,
  ticketTypes,
  users,
} from "../src/db/schema";
import { buildApp } from "../src/app";
import {
  EMAIL_ALREADY_REGISTERED_MESSAGE,
  EMAIL_NOT_ALLOWED_MESSAGE,
} from "../src/services/guest-checkout.service";

const integration =
  process.env.RUN_INTEGRATION === "1" ? describe : describe.skip;

integration("guest registration without login", () => {
  const app = buildApp();
  let owner: { id: string; email: string };
  beforeAll(async () => {
    const target = new URL(process.env.DATABASE_URL!);
    if (
      !["127.0.0.1", "localhost"].includes(target.hostname) ||
      !target.pathname.includes("evaluation")
    )
      throw new Error("Integration tests require a local evaluation database.");
    process.env.NODE_ENV = "test";
    await app.ready();
    const [row] = await db
      .insert(users)
      .values({
        name: "owner",
        email: `${randomUUID()}@example.test`,
        slug: randomUUID(),
      })
      .returning();
    owner = { id: row!.id, email: row!.email };
  });
  afterAll(async () => {
    await app.close();
  });

  async function freeEvent() {
    const [event] = await db
      .insert(events)
      .values({
        title: "Guest fixture",
        organizationId: owner.id,
        slug: randomUUID(),
        status: "published",
        capacity: 50,
        startDate: new Date(Date.now() + 86400000),
        endDate: new Date(Date.now() + 172800000),
        timezone: "Asia/Kolkata",
      })
      .returning();
    const [tier] = await db
      .insert(ticketTypes)
      .values({
        eventId: event!.id,
        name: "Free",
        price: "0.00",
        quantityLimit: 50,
      })
      .returning();
    return { event: event!, tier: tier! };
  }
  const register = (
    f: { event: { id: string }; tier: { id: string } },
    guest: { name: string; email: string },
  ) =>
    app.inject({
      method: "POST",
      url: "/api/orders",
      headers: { "idempotency-key": randomUUID() },
      payload: { eventId: f.event.id, ticketTypeId: f.tier.id, guest },
    });

  test("registers a new email without a login and attaches it to a new account", async () => {
    const f = await freeEvent();
    const email = `Guest-${randomUUID()}@Example.test`;
    const res = await register(f, { name: "Asha", email });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.order.status).toBe("completed");
    expect(body.ticketId).toBeTruthy();
    expect(typeof body.orderToken).toBe("string");
    expect(res.headers["set-cookie"]).toBeUndefined();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase()));
    expect(user).toMatchObject({ name: "Asha", isVerified: false });
    const [ticket] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, body.ticketId));
    expect(ticket!.userId).toBe(user!.id);
  });

  test("attaches to an existing account and keeps its name", async () => {
    const f = await freeEvent();
    const email = `${randomUUID()}@example.test`;
    const [existing] = await db
      .insert(users)
      .values({ name: "Real Name", email, slug: randomUUID(), isVerified: true })
      .returning();
    const res = await register(f, { name: "Someone Else", email: email.toUpperCase() });
    expect(res.statusCode).toBe(201);
    const [ticket] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, res.json().ticketId));
    expect(ticket!.userId).toBe(existing!.id);
    const [after] = await db.select().from(users).where(eq(users.id, existing!.id));
    expect(after!.name).toBe("Real Name");
  });

  test("check-email allows a new email and reports why others cannot register", async () => {
    const f = await freeEvent();
    const check = (email: string) =>
      app.inject({
        method: "POST",
        url: "/api/orders/check-email",
        payload: { eventId: f.event.id, email },
      });
    expect((await check(`${randomUUID()}@example.test`)).statusCode).toBe(200);
    const organizer = await check(owner.email);
    expect(organizer.statusCode).toBe(403);
    expect(organizer.json().error).toBe(EMAIL_NOT_ALLOWED_MESSAGE);

    const [member] = await db
      .insert(users)
      .values({ name: "member", email: `${randomUUID()}@example.test`, slug: randomUUID() })
      .returning();
    const [role] = await db
      .insert(eventRoles)
      .values({ eventId: f.event.id, name: "Helper", permissions: [] })
      .returning();
    await db
      .insert(eventTeamMembers)
      .values({ eventId: f.event.id, userId: member!.id, roleId: role!.id });
    expect((await check(member!.email)).statusCode).toBe(403);
    const email = `${randomUUID()}@example.test`;
    expect((await register(f, { name: "Asha", email })).statusCode).toBe(201);
    const again = await check(email.toUpperCase());
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe(EMAIL_ALREADY_REGISTERED_MESSAGE);
  });

  test("refuses organizers and duplicate registrations at checkout too", async () => {
    const f = await freeEvent();
    expect(
      (await register(f, { name: "Owner", email: owner.email })).statusCode,
    ).toBe(403);
    const email = `${randomUUID()}@example.test`;
    expect((await register(f, { name: "Asha", email })).statusCode).toBe(201);
    expect((await register(f, { name: "Asha", email })).statusCode).toBe(409);
  });

  test("still requires a login when no guest details are sent", async () => {
    const f = await freeEvent();
    const res = await app.inject({
      method: "POST",
      url: "/api/orders",
      headers: { "idempotency-key": randomUUID() },
      payload: { eventId: f.event.id, ticketTypeId: f.tier.id },
    });
    expect(res.statusCode).toBe(401);
  });

  test("the order token follows only its own order and is never a login", async () => {
    const f = await freeEvent();
    const first = await register(f, {
      name: "Asha",
      email: `${randomUUID()}@example.test`,
    });
    const second = await register(f, {
      name: "Ravi",
      email: `${randomUUID()}@example.test`,
    });
    const { order, orderToken } = first.json();
    const status = await app.inject({
      method: "GET",
      url: `/api/orders/${order.id}`,
      headers: { "x-order-token": orderToken },
    });
    expect(status.statusCode).toBe(200);
    expect(status.json().order.status).toBe("completed");
    const other = await app.inject({
      method: "GET",
      url: `/api/orders/${second.json().order.id}`,
      headers: { "x-order-token": orderToken },
    });
    expect(other.statusCode).toBe(403);
    const asLogin = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: `Bearer ${orderToken}` },
    });
    expect(asLogin.statusCode).toBe(401);
    const noToken = await app.inject({
      method: "GET",
      url: `/api/orders/${order.id}`,
    });
    expect(noToken.statusCode).toBe(401);
    const stored = await db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.id, order.id)));
    expect(stored).toHaveLength(1);
  });
});
