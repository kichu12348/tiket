import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHmac, randomUUID } from "node:crypto";
import { WebSocket as WebSocketClient } from "ws";
import db, { sqlClient } from "../src/db";
import {
  coupons,
  events,
  forms,
  formResponses,
  orders,
  tickets,
  ticketTypes,
  users,
  refunds,
} from "../src/db/schema";
import { eq } from "drizzle-orm";
import { buildApp } from "../src/app";
import {
  createCheckout,
  initializeGatewayOrder,
  checkoutStatus,
  cancelCheckout,
} from "../src/services/checkout.service";
import {
  applyPayment,
  processInbox,
} from "../src/services/payment-lifecycle.service";
import {
  setTestGateway,
  RazorpayGatewayAdapter,
  type GatewayOrder,
  type GatewayPayment,
  type GatewayRefund,
  type PaymentGateway,
} from "../src/services/gateway.service";
import { processRefunds, requestRefund } from "../src/services/refund.service";
import { changeAdmission } from "../src/utils/admission";
import {
  eventRoles,
  eventTeamMembers,
  webhookInbox,
  orderItems,
} from "../src/db/schema";
import {
  cleanupExpiredHolds,
  emitEvent,
  EVENT_CHANGED_CHANNEL,
} from "../src/services/inventory.service";
import { startWorkers } from "../src/services/workers.service";
import { getVersion } from "../src/services/version.service";
import { reconcilePayments } from "../src/services/payment-lifecycle.service";

const integration =
  process.env.RUN_INTEGRATION === "1" ? describe : describe.skip;
integration("commerce against PostgreSQL", () => {
  const remoteOrders = new Map<string, GatewayOrder>();
  const payments = new Map<string, GatewayPayment>();
  const remoteRefunds = new Map<string, GatewayRefund>();
  let refundCalls = 0;
  let createCalls = 0;
  let unknownRefund = false;
  const razorpayAdapter = new RazorpayGatewayAdapter();
  const fake: PaymentGateway = {
    providerName: "razorpay",
    getClientConfig(order) {
      return razorpayAdapter.getClientConfig(order);
    },
    verifyClientCallback(params) {
      return razorpayAdapter.verifyClientCallback(params);
    },
    verifyAndParseWebhook(rawBody, headers) {
      return razorpayAdapter.verifyAndParseWebhook(rawBody, headers);
    },
    async createOrder(amount, receipt) {
      createCalls++;
      const order = {
        id: `order_${randomUUID()}`,
        amount,
        currency: "INR",
        receipt,
      };
      remoteOrders.set(order.id, order);
      return order;
    },
    async findOrder(receipt) {
      return [...remoteOrders.values()].find(
        (order) => order.receipt === receipt,
      );
    },
    async fetchPayment(id) {
      const payment = payments.get(id);
      if (!payment) throw new Error("Unknown payment");
      return payment;
    },
    async orderPayments(id) {
      return [...payments.values()].filter(
        (payment) => payment.order_id === id,
      );
    },
    async createRefund(paymentId, amount, commandId) {
      refundCalls++;
      const refund = {
        id: `rfnd_${randomUUID()}`,
        payment_id: paymentId,
        amount,
        status: "processed",
        notes: { commandId },
      };
      remoteRefunds.set(refund.id, refund);
      if (unknownRefund) {
        unknownRefund = false;
        throw new Error("Response lost");
      }
      return refund;
    },
    async refunds(paymentId) {
      return [...remoteRefunds.values()].filter(
        (refund) => refund.payment_id === paymentId,
      );
    },
  };
  const app = buildApp();
  let owner: string;
  let buyer: string;
  let stranger: string;
  beforeAll(async () => {
    const target = new URL(process.env.DATABASE_URL!);
    if (
      !["127.0.0.1", "localhost"].includes(target.hostname) ||
      !target.pathname.includes("evaluation")
    )
      throw new Error("Integration tests require a local evaluation database.");
    process.env.NODE_ENV = "test";
    process.env.RAZORPAY_KEY_ID = "rzp_test_fixture";
    process.env.RAZORPAY_KEY_SECRET = "test-secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "test-webhook";
    delete process.env.RAZORPAY_ACCOUNT_ID;
    for (const key of [
      "TICKET_TAX_BPS",
      "PLATFORM_FEE_BPS",
      "PLATFORM_FEE_PAISE",
      "FEE_TAX_BPS",
    ])
      process.env[key] = "0";
    setTestGateway(fake);
    await app.ready();
    const records = await db
      .insert(users)
      .values(
        ["owner", "buyer", "stranger"].map((name) => ({
          name,
          email: `${randomUUID()}@example.test`,
          slug: randomUUID(),
        })),
      )
      .returning();
    [owner, buyer, stranger] = records.map((row) => row.id) as [
      string,
      string,
      string,
    ];
  });
  afterAll(async () => {
    await app.close();
  });
  async function fixture(price = "100.00", capacity = 100, approval = false) {
    const [event] = await db
      .insert(events)
      .values({
        title: "Commerce fixture",
        organizationId: owner,
        slug: randomUUID(),
        status: "published",
        capacity,
        requireApproval: approval,
        startDate: new Date(Date.now() + 86400000),
        endDate: new Date(Date.now() + 172800000),
        timezone: "Asia/Kolkata",
        platformFeeBps: Number(process.env.PLATFORM_FEE_BPS ?? 0),
        gatewayFeeBps: Number(process.env.GATEWAY_FEE_BPS ?? 0),
      })
      .returning();
    const [tier] = await db
      .insert(ticketTypes)
      .values({
        eventId: event!.id,
        name: "General",
        price,
        quantityLimit: capacity,
        isRefundable: true,
        refundableUntil: new Date(Date.now() + 7 * 86400000),
      })
      .returning();
    return {
      event: event!,
      tier: tier!,
      body: { eventId: event!.id, ticketTypeId: tier!.id },
    };
  }
  async function capture(orderId: string) {
    await initializeGatewayOrder(orderId);
    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, orderId));
    const payment = {
      id: `pay_${randomUUID()}`,
      order_id: order!.paymentIntentId!,
      amount: order!.totalPaise,
      currency: "INR",
      status: "captured",
      amount_refunded: 0,
    };
    payments.set(payment.id, payment);
    await db.transaction((tx) => applyPayment(tx, payment));
    return payment;
  }
  const token = (id: string) => ({
    authorization: `Bearer ${app.jwt.sign({ id })}`,
  });
  test("HTTP validation rejects missing idempotency and mock payment route is gone", async () => {
    const f = await fixture();
    const response = await app.inject({
      method: "POST",
      url: "/api/orders",
      headers: token(buyer),
      payload: f.body,
    });
    expect(response.statusCode).toBe(400);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/orders/${randomUUID()}/pay`,
          headers: token(buyer),
        })
      ).statusCode,
    ).toBe(404);
  });
  test("checkout retries allocate once and payload reuse conflicts", async () => {
    const f = await fixture();
    const key = randomUUID();
    const results = await Promise.all(
      Array.from({ length: 8 }, () => createCheckout(f.body, buyer, key)),
    );
    expect(new Set(results.map((row) => row.id)).size).toBe(1);
    expect((await checkoutStatus(results[0]!.id, buyer)).tickets).toHaveLength(
      1,
    );
    await expect(
      createCheckout({ ...f.body, code: "DIFFERENT" }, buyer, key),
    ).rejects.toMatchObject({ statusCode: 409 });
    const before = createCalls;
    await Promise.all(results.map((row) => initializeGatewayOrder(row.id)));
    expect(createCalls - before).toBe(1);
  });
  test("20 concurrent buyers cannot oversell the final event/tier spot", async () => {
    const f = await fixture("100.00", 1);
    const buyers = await db
      .insert(users)
      .values(
        Array.from({ length: 20 }, () => ({
          name: "Concurrent buyer",
          email: `${randomUUID()}@example.test`,
          slug: randomUUID(),
        })),
      )
      .returning();
    const results = await Promise.allSettled(
      buyers.map((record) => createCheckout(f.body, record.id, randomUUID())),
    );
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
  });
  test("coupon usage is reserved atomically and released on abandonment", async () => {
    const f = await fixture();
    await db.insert(coupons).values({
      eventId: f.event.id,
      code: "EARLY",
      kind: "fixed",
      value: 2000,
      maxUses: 1,
    });
    const body = { ...f.body, code: "early" };
    const first = await createCheckout(body, buyer, randomUUID());
    expect(first.totalPaise).toBe(8000);
    await expect(
      createCheckout(body, stranger, randomUUID()),
    ).rejects.toMatchObject({ statusCode: 409 });
    await cancelCheckout(first.id, buyer);
    expect(
      (await createCheckout(body, stranger, randomUUID())).totalPaise,
    ).toBe(8000);
  });
  test("free registrations confirm; unpaid and approval tickets cannot enter", async () => {
    const f = await fixture("0.00", 2, true);
    const order = await createCheckout(f.body, buyer, randomUUID());
    const status = await checkoutStatus(order.id, buyer);
    expect(status.order?.registrationStatus).toBe("pending_approval");
    await expect(
      changeAdmission(f.event.id, status.tickets[0]!.id, owner),
    ).rejects.toMatchObject({ statusCode: 409 });
    const response = await app.inject({
      method: "POST",
      url: `/api/commerce/${f.event.id}/orders/${order.id}/decision`,
      headers: token(owner),
      payload: { decision: "approve" },
    });
    expect(response.statusCode).toBe(200);
    expect(
      (await changeAdmission(f.event.id, status.tickets[0]!.id, owner)).status,
    ).toBe("used");
  });
  test("capture is idempotent and a delayed failure cannot undo it", async () => {
    const f = await fixture();
    const order = await createCheckout(f.body, buyer, randomUUID());
    const payment = await capture(order.id);
    await Promise.all(
      Array.from({ length: 6 }, () =>
        db.transaction((tx) => applyPayment(tx, payment)),
      ),
    );
    await db.transaction((tx) =>
      applyPayment(tx, { ...payment, status: "failed" }),
    );
    const status = await checkoutStatus(order.id, buyer);
    expect(status.order?.paymentStatus).toBe("success");
    expect(status.tickets[0]?.status).toBe("active");
    await expect(
      changeAdmission(f.event.id, status.tickets[0]!.id, stranger),
    ).rejects.toMatchObject({ statusCode: 403 });
    await changeAdmission(f.event.id, status.tickets[0]!.id, owner);
    await expect(
      changeAdmission(f.event.id, status.tickets[0]!.id, owner),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
  test("raw webhook signatures, replay and out-of-order delivery", async () => {
    const f = await fixture();
    const order = await createCheckout(f.body, buyer, randomUUID());
    await initializeGatewayOrder(order.id);
    const status = await checkoutStatus(order.id, buyer);
    const payment = {
      id: `pay_${randomUUID()}`,
      order_id: status.order!.paymentIntentId!,
      amount: order.totalPaise,
      currency: "INR",
      status: "captured",
      amount_refunded: 0,
    };
    const raw = JSON.stringify(
      { event: "payment.captured", payload: { payment: { entity: payment } } },
      null,
      2,
    );
    const signature = createHmac("sha256", "test-webhook")
      .update(raw)
      .digest("hex");
    const id = randomUUID();
    const headers = {
      "content-type": "application/json",
      "x-razorpay-signature": signature,
      "x-razorpay-event-id": id,
    };
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/payments/webhook",
          headers,
          payload: raw + " ",
        })
      ).statusCode,
    ).toBe(400);
    for (let i = 0; i < 2; i++)
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/payments/webhook",
            headers,
            payload: raw,
          })
        ).statusCode,
      ).toBe(200);
    await processInbox();
    await processInbox();
    expect((await checkoutStatus(order.id, buyer)).tickets[0]?.status).toBe(
      "active",
    );
  });
  test("callback signed for another gateway order cannot fulfill", async () => {
    const f = await fixture();
    const order = await createCheckout(f.body, buyer, randomUUID());
    await initializeGatewayOrder(order.id);
    const wrong = "order_wrong";
    const pay = "pay_wrong";
    const response = await app.inject({
      method: "POST",
      url: "/api/payments/verify",
      headers: token(buyer),
      payload: {
        orderId: order.id,
        razorpayOrderId: wrong,
        razorpayPaymentId: pay,
        razorpaySignature: createHmac("sha256", "test-secret")
          .update(`${wrong}|${pay}`)
          .digest("hex"),
      },
    });
    expect(response.statusCode).toBe(400);
    expect((await checkoutStatus(order.id, buyer)).order?.paymentStatus).toBe(
      "pending",
    );
  });
  test("lazy expiry admits another buyer; late capture is refunded", async () => {
    const f = await fixture("100.00", 1);
    const old = await createCheckout(f.body, buyer, randomUUID());
    await initializeGatewayOrder(old.id);
    await db
      .update(orders)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(orders.id, old.id));
    const next = await createCheckout(f.body, stranger, randomUUID());
    expect(next.reservationState).toBe("held");
    await capture(old.id);
    await processRefunds();
    const status = await checkoutStatus(old.id, buyer);
    expect(status.order?.paymentStatus).toBe("refunded");
    expect(status.tickets[0]?.status).toBe("refunded");
    expect(
      (await checkoutStatus(next.id, stranger)).order?.reservationState,
    ).toBe("held");
  });
  test("partial and full refunds are capped and idempotent", async () => {
    const f = await fixture();
    const order = await createCheckout(f.body, buyer, randomUUID());
    await capture(order.id);
    const key = randomUUID();
    const command = { amountPaise: 2000, reason: "Partial goodwill" };
    await requestRefund(order.id, owner, key, command);
    await requestRefund(order.id, owner, key, command);
    const before = refundCalls;
    await processRefunds();
    await processRefunds();
    expect(refundCalls - before).toBe(1);
    expect((await checkoutStatus(order.id, buyer)).order?.paymentStatus).toBe(
      "partially_refunded",
    );
    await expect(
      requestRefund(order.id, owner, randomUUID(), {
        amountPaise: 8001,
        reason: "Over limit",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await requestRefund(order.id, owner, randomUUID(), {
      amountPaise: 8000,
      reason: "Remaining balance",
    });
    await processRefunds();
    expect((await checkoutStatus(order.id, buyer)).order?.paymentStatus).toBe(
      "refunded",
    );
  });
  test("unknown provider refund outcome reconciles without issuing twice", async () => {
    const f = await fixture();
    const order = await createCheckout(f.body, buyer, randomUUID());
    await capture(order.id);
    unknownRefund = true;
    const before = refundCalls;
    await requestRefund(order.id, owner, randomUUID(), {
      amountPaise: order.totalPaise,
      reason: "Response loss",
    });
    await processRefunds();
    await processRefunds();
    expect(refundCalls - before).toBe(1);
    expect((await checkoutStatus(order.id, buyer)).order?.paymentStatus).toBe(
      "refunded",
    );
  });
  test("requireApproval applies only to free orders; paid orders confirm on capture and free declines release capacity", async () => {
    const paid = await fixture("100.00", 1, true);
    const paidOrder = await createCheckout(paid.body, buyer, randomUUID());
    expect(paidOrder.requireApproval).toBe(false);
    await capture(paidOrder.id);
    const paidStatus = await checkoutStatus(paidOrder.id, buyer);
    expect(paidStatus.order?.registrationStatus).toBe("confirmed");
    expect(paidStatus.tickets[0]?.status).toBe("active");

    const f = await fixture("0.00", 1, true);
    const order = await createCheckout(f.body, buyer, randomUUID());
    expect(order.requireApproval).toBe(true);
    const status = await checkoutStatus(order.id, buyer);
    expect(status.order?.registrationStatus).toBe("pending_approval");
    expect(status.tickets[0]?.status).toBe("pending_approval");
    await expect(
      createCheckout(f.body, stranger, randomUUID()),
    ).rejects.toMatchObject({ statusCode: 409 });
    const url = `/api/commerce/${f.event.id}/orders/${order.id}/decision`;
    expect(
      (
        await app.inject({
          method: "POST",
          url,
          headers: token(owner),
          payload: { decision: "decline" },
        })
      ).statusCode,
    ).toBe(200);
    const declinedStatus = await checkoutStatus(order.id, buyer);
    expect(declinedStatus.order?.registrationStatus).toBe("declined");
    expect(declinedStatus.tickets[0]?.status).toBe("cancelled");
    const nextOrder = await createCheckout(f.body, stranger, randomUUID());
    expect(nextOrder.registrationStatus).toBe("pending_approval");
  });
  test("socket ticket is single-use and event-scoped", async () => {
    const f = await fixture("0.00");
    const response = await app.inject({
      method: "POST",
      url: `/api/realtime/events/${f.event.id}/connect`,
      headers: token(owner),
    });
    expect(response.statusCode).toBe(200);
    const { ticket } = response.json<{ ticket: string }>();
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    const socket = new WebSocketClient(
      address.replace("http:", "ws:") + "/api/realtime/ws",
      { headers: { Origin: "http://localhost:3000" } },
    );
    await new Promise<void>((resolve) =>
      socket.addEventListener("open", () => resolve(), { once: true }),
    );
    const ready = new Promise<string>((resolve) =>
      socket.addEventListener("message", (data) => resolve(String(data.data)), {
        once: true,
      }),
    );
    socket.send(JSON.stringify({ ticket }));
    expect(JSON.parse(await ready).eventId).toBe(f.event.id);
    const changed = new Promise<string>((resolve) =>
      socket.addEventListener("message", (data) => resolve(String(data.data)), {
        once: true,
      }),
    );
    await createCheckout(f.body, buyer, randomUUID());
    expect(JSON.parse(await changed).type).toBe("event.changed");
    socket.close();
    const replay = new WebSocketClient(
      address.replace("http:", "ws:") + "/api/realtime/ws",
      { headers: { Origin: "http://localhost:3000" } },
    );
    await new Promise<void>((resolve) =>
      replay.addEventListener("open", () => resolve(), { once: true }),
    );
    const closed = new Promise<number>((resolve) =>
      replay.addEventListener("close", (event) => resolve(event.code), {
        once: true,
      }),
    );
    replay.send(JSON.stringify({ ticket }));
    expect(await closed).toBe(4001);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/realtime/events/${f.event.id}/connect`,
          headers: token(stranger),
        })
      ).statusCode,
    ).toBe(403);
  });
  test("multi-instance socket updates and revocation keep scanner data minimal", async () => {
    const f = await fixture("0.00");
    const [role] = await db
      .insert(eventRoles)
      .values({
        eventId: f.event.id,
        name: "Scanner",
        permissions: ["scan_tickets"],
      })
      .returning();
    const [member] = await db
      .insert(eventTeamMembers)
      .values({ eventId: f.event.id, userId: stranger, roleId: role!.id })
      .returning();
    const second = buildApp();
    await second.ready();
    const address = await second.listen({ port: 0, host: "127.0.0.1" });
    try {
      expect(
        (
          await second.inject({
            url: "/api/realtime/ws",
            headers: { origin: "https://unrelated.example" },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await second.inject({
            url: `/api/commerce/${f.event.id}/finance`,
            headers: token(stranger),
          })
        ).statusCode,
      ).toBe(403);
      const response = await app.inject({
        method: "POST",
        url: `/api/realtime/events/${f.event.id}/connect`,
        headers: token(stranger),
      });
      const socket = new WebSocketClient(
        address.replace("http:", "ws:") + "/api/realtime/ws",
        { headers: { Origin: "http://localhost:3000" } },
      );
      await new Promise<void>((resolve) => socket.once("open", resolve));
      const ready = new Promise<string>((resolve) =>
        socket.once("message", (data) => resolve(data.toString())),
      );
      socket.send(JSON.stringify(response.json()));
      expect(JSON.parse(await ready).type).toBe("ready");
      const changed = new Promise<string>((resolve) =>
        socket.once("message", (data) => resolve(data.toString())),
      );
      const registration = await app.inject({
        method: "POST",
        url: "/api/orders",
        headers: { ...token(buyer), "idempotency-key": randomUUID() },
        payload: f.body,
      });
      expect(registration.statusCode).toBe(201);
      const message = JSON.parse(await changed) as Record<string, unknown>;
      expect(Object.keys(message).sort()).toEqual([
        "eventId",
        "type",
        "version",
      ]);
      const closed = new Promise<number>((resolve) =>
        socket.once("close", resolve),
      );
      await db
        .delete(eventTeamMembers)
        .where(eq(eventTeamMembers.id, member!.id));
      expect(await closed).toBe(4003);
    } finally {
      await second.close();
    }
  });
  test("refund-before-capture inbox retries converge and reject wrong amounts", async () => {
    const f = await fixture();
    const order = await createCheckout(f.body, buyer, randomUUID());
    await initializeGatewayOrder(order.id);
    const status = await checkoutStatus(order.id, buyer);
    const payment = {
      id: `pay_${randomUUID()}`,
      order_id: status.order!.paymentIntentId!,
      amount: order.totalPaise,
      currency: "INR",
      status: "captured",
      amount_refunded: order.totalPaise,
    };
    const refund = {
      id: `rfnd_${randomUUID()}`,
      payment_id: payment.id,
      amount: order.totalPaise,
      status: "processed",
      notes: {},
    };
    const id = randomUUID();
    await db.insert(webhookInbox).values({
      id,
      payload: {
        event: "refund.processed",
        payload: { refund: { entity: refund } },
      },
    });
    await processInbox();
    expect(
      (await db.select().from(webhookInbox).where(eq(webhookInbox.id, id)))[0]
        ?.processedAt,
    ).toBeNull();
    await expect(
      db.transaction((tx) => applyPayment(tx, { ...payment, amount: 1 })),
    ).rejects.toMatchObject({ statusCode: 409 });
    await db.transaction((tx) => applyPayment(tx, payment));
    await processInbox();
    expect((await checkoutStatus(order.id, buyer)).order?.paymentStatus).toBe(
      "refunded",
    );
  });
  test("capture/cancel/cleanup races preserve capacity and never resurrect voided passes", async () => {
    const f = await fixture("100.00", 1);
    const order = await createCheckout(f.body, buyer, randomUUID());
    await initializeGatewayOrder(order.id);
    await db
      .update(orders)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(orders.id, order.id));
    await Promise.all([
      capture(order.id),
      cancelCheckout(order.id, buyer),
      cleanupExpiredHolds(),
      cleanupExpiredHolds(),
    ]);
    await processRefunds();
    const status = await checkoutStatus(order.id, buyer);
    // Either the buyer cancelled first (refund) or the hold expired first and the
    // late payment was honoured. Both are valid; overselling is not.
    if (status.order?.reservationState === "confirmed") {
      expect(status.tickets[0]?.status).toBe("active");
      await expect(
        createCheckout(f.body, stranger, randomUUID()),
      ).rejects.toMatchObject({ statusCode: 409 });
    } else {
      expect(status.order?.reservationState).toBe("released");
      expect(status.tickets[0]?.status).toBe("refunded");
      expect(
        (await createCheckout(f.body, stranger, randomUUID())).reservationState,
      ).toBe("held");
    }
  });
  test("authorized payments do not issue tickets; reconciliation repairs a lost callback", async () => {
    const f = await fixture();
    const order = await createCheckout(f.body, buyer, randomUUID());
    await initializeGatewayOrder(order.id);
    const status = await checkoutStatus(order.id, buyer);
    const payment = {
      id: `pay_${randomUUID()}`,
      order_id: status.order!.paymentIntentId!,
      amount: order.totalPaise,
      currency: "INR",
      status: "authorized",
      amount_refunded: 0,
    };
    await db.transaction((tx) => applyPayment(tx, payment));
    expect((await checkoutStatus(order.id, buyer)).tickets[0]?.status).toBe(
      "pending",
    );
    payments.set(payment.id, { ...payment, status: "captured" });
    // Not due yet: the first backup check is scheduled after the hold ends.
    expect((await reconcilePayments()).recovered).toBe(0);
    expect((await checkoutStatus(order.id, buyer)).tickets[0]?.status).toBe(
      "pending",
    );
    await db
      .update(orders)
      .set({ nextReconcileAt: new Date(Date.now() - 1000) })
      .where(eq(orders.id, order.id));
    expect((await reconcilePayments()).recovered).toBe(1);
    expect((await checkoutStatus(order.id, buyer)).tickets[0]?.status).toBe(
      "active",
    );
  });
  test("workers wake on committed rows and bump the version when an event changes", async () => {
    const workerApp = buildApp();
    startWorkers(workerApp);
    const waitUntil = async (check: () => Promise<boolean>) => {
      for (let i = 0; i < 60; i++) {
        if (await check()) return true;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return false;
    };
    try {
      // An "ignored" webhook has no side effects, so only the wake-up is observed.
      const id = `evt_${randomUUID()}`;
      await db
        .insert(webhookInbox)
        .values({ id, payload: { kind: "ignored" } });
      expect(
        await waitUntil(
          async () =>
            (
              await db
                .select()
                .from(webhookInbox)
                .where(eq(webhookInbox.id, id))
            )[0]?.processedAt != null,
        ),
      ).toBe(true);

      const f = await fixture("0.00");
      const before = await getVersion(f.event.id);
      // The listener may still be connecting; announce until it hears one.
      expect(
        await waitUntil(async () => {
          await db.transaction((tx) =>
            emitEvent(tx, f.event.id, "tickets.changed"),
          );
          await new Promise((resolve) => setTimeout(resolve, 400));
          return (await getVersion(f.event.id)) > before;
        }),
      ).toBe(true);
    } finally {
      await workerApp.close();
    }
  }, 20000);
  test("backup checks follow the schedule and stop after the last one", async () => {
    const f = await fixture();
    const order = await createCheckout(f.body, buyer, randomUUID());
    await initializeGatewayOrder(order.id);
    for (let attempt = 1; attempt <= 6; attempt++) {
      await db
        .update(orders)
        .set({ nextReconcileAt: new Date(Date.now() - 1000) })
        .where(eq(orders.id, order.id));
      expect((await reconcilePayments()).processed).toBe(1);
      const [row] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, order.id));
      expect(row!.reconcileAttempts).toBe(attempt);
      if (attempt < 6)
        expect(row!.nextReconcileAt!.getTime()).toBeGreaterThan(Date.now());
      else expect(row!.nextReconcileAt).toBeNull();
    }
    expect((await reconcilePayments()).processed).toBe(0);
  });
  test("a payment after the hold expired is confirmed while seats remain", async () => {
    const f = await fixture("100.00", 1);
    const order = await createCheckout(f.body, buyer, randomUUID());
    await initializeGatewayOrder(order.id);
    await db
      .update(orders)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(orders.id, order.id));
    await cleanupExpiredHolds();
    const [released] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, order.id));
    // The order is kept so a late payment can still be matched to it.
    expect(released?.reservationState).toBe("released");
    expect(released?.registrationStatus).toBe("expired");
    await capture(order.id);
    const status = await checkoutStatus(order.id, buyer);
    expect(status.order?.reservationState).toBe("confirmed");
    expect(status.order?.registrationStatus).toBe("confirmed");
    expect(status.tickets[0]?.status).toBe("active");
  });
  test("a payment on an order the buyer cancelled is refunded", async () => {
    const f = await fixture("100.00", 1);
    const order = await createCheckout(f.body, buyer, randomUUID());
    await initializeGatewayOrder(order.id);
    await cancelCheckout(order.id, buyer);
    await capture(order.id);
    await processRefunds();
    const status = await checkoutStatus(order.id, buyer);
    expect(status.order?.paymentStatus).toBe("refunded");
    expect(status.tickets[0]?.status).toBe("refunded");
  });
  test("an unpaid hold with no gateway order is deleted when it expires", async () => {
    const f = await fixture("100.00", 1);
    const order = await createCheckout(f.body, buyer, randomUUID());
    await db
      .update(orders)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(orders.id, order.id));
    await cleanupExpiredHolds();
    expect(
      await db.select().from(orders).where(eq(orders.id, order.id)),
    ).toHaveLength(0);
  });
  test("event capacity edits cannot cut into existing allocations", async () => {
    const f = await fixture("0.00", 2);
    await createCheckout(f.body, buyer, randomUUID());
    await createCheckout(f.body, stranger, randomUUID());
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/events/${f.event.id}`,
          headers: token(owner),
          payload: { capacity: 1 },
        })
      ).statusCode,
    ).toBe(409);
  });
  test("custom SMTP configuration validates and returns no secrets", async () => {
    const f = await fixture();
    process.env.CREDENTIAL_ENCRYPTION_KEY = "ab".repeat(32);
    const url = `/api/connections/events/${f.event.id}/mail`;
    const response = await app.inject({
      method: "PUT",
      url,
      headers: token(owner),
      payload: {
        provider: "smtp",
        host: "smtp.example.test",
        port: 587,
        secure: false,
        username: "fixture",
        password: "fixture-secret",
        fromEmail: "test@example.test",
      },
    });
    expect(response.statusCode).toBe(200);
    const visible = await app.inject({ url, headers: token(owner) });
    expect(visible.body).not.toContain("fixture-secret");
    expect(visible.json().custom).toBe(true);
  });
  test("order line snapshots survive tier edits and reject direct mutations", async () => {
    const f = await fixture();
    const order = await createCheckout(f.body, buyer, randomUUID());
    await db
      .update(ticketTypes)
      .set({ price: "999.00", name: "Renamed" })
      .where(eq(ticketTypes.id, f.tier.id));
    const [line] = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id));
    expect(line?.unitPricePaise).toBe(10000);
    expect(line?.name).toBe("General");
    await expect(
      Promise.resolve(
        db
          .update(orderItems)
          .set({ unitPricePaise: 123, totalPaise: 123 })
          .where(eq(orderItems.id, line!.id)),
      ),
    ).rejects.toThrow();
  });
  test("organizer roster, analytics, finance and door APIs share the ledger", async () => {
    const f = await fixture("0.00");
    const order = await createCheckout(f.body, buyer, randomUUID());
    const state = await checkoutStatus(order.id, buyer);
    const roster = await app.inject({
      url: `/api/attendees/${f.event.id}`,
      headers: token(owner),
    });
    expect(roster.statusCode).toBe(200);
    expect(roster.json().total).toBe(1);
    const stats = await app.inject({
      url: `/api/attendees/${f.event.id}/stats`,
      headers: token(owner),
    });
    expect(stats.statusCode).toBe(200);
    expect(stats.json().totalAttendees).toBe(1);
    expect(
      (
        await app.inject({
          url: `/api/commerce/${f.event.id}/finance`,
          headers: token(owner),
        })
      ).statusCode,
    ).toBe(200);
    const pass = await app.inject({
      url: `/api/tickets/${state.tickets[0]!.id}`,
      headers: token(buyer),
    });
    expect(pass.statusCode).toBe(200);
    expect(pass.json().ticketType.price).toBe("0.00");
    const scan = await app.inject({
      method: "POST",
      url: "/api/check-ins/scan",
      headers: token(owner),
      payload: { eventId: f.event.id, qrCode: pass.json().qrCode },
    });
    expect(scan.statusCode).toBe(201);
    expect(scan.json().ticket.status).toBe("used");
  });
  test("inventory configuration broadcasts and preserves order history", async () => {
    const f = await fixture("0.00");
    const heard: string[] = [];
    const subscription = await sqlClient.listen(
      EVENT_CHANGED_CHANNEL,
      (eventId) => heard.push(eventId),
    );
    const extra = await app.inject({
      method: "POST",
      url: `/api/ticket-types/${f.event.id}`,
      headers: token(owner),
      payload: { name: "Additional", price: 0 },
    });
    expect(extra.statusCode).toBe(201);
    // The change is announced on commit; the listener turns it into a version bump.
    for (let i = 0; i < 40 && !heard.includes(f.event.id); i++)
      await new Promise((resolve) => setTimeout(resolve, 50));
    expect(heard).toContain(f.event.id);
    await subscription.unlisten();
    await createCheckout(f.body, buyer, randomUUID());
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/ticket-types/${f.event.id}/${f.tier.id}`,
          headers: token(owner),
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/events/${f.event.id}`,
          headers: token(owner),
        })
      ).statusCode,
    ).toBe(409);
    const unsold = await fixture("0.00");
    await app.inject({
      method: "PATCH",
      url: `/api/events/${unsold.event.id}`,
      headers: token(owner),
      payload: { title: "Updated unsold event" },
    });
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/events/${unsold.event.id}`,
          headers: token(owner),
        })
      ).statusCode,
    ).toBe(200);
  });
  test("checkout writes registration responses to form_responses and attendee/pass APIs return them", async () => {
    const f = await fixture("0.00");
    const fieldId = randomUUID();
    await db.insert(forms).values({
      eventId: f.event.id,
      type: "registration",
      title: "Registration Form",
      fields: [
        {
          id: fieldId,
          eventId: f.event.id,
          name: "company",
          label: "Company",
          fieldType: "text",
          isRequired: true,
          options: null,
          sortOrder: 0,
          page: 1,
          createdAt: new Date().toISOString(),
        },
      ],
    });

    const order = await createCheckout(
      {
        eventId: f.event.id,
        ticketTypeId: f.tier.id,
        formResponses: [{ fieldId, responseValue: "Tiket Labs" }],
      },
      buyer,
      randomUUID(),
    );
    const state = await checkoutStatus(order.id, buyer);
    const ticketId = state.tickets[0]!.id;

    const savedRows = await db
      .select()
      .from(formResponses)
      .where(eq(formResponses.ticketId, ticketId));
    expect(savedRows).toHaveLength(1);
    expect(savedRows[0]!.type).toBe("registration");
    expect(savedRows[0]!.responses).toEqual([
      { fieldId, responseValue: "Tiket Labs" },
    ]);

    const attendeeResp = await app.inject({
      url: `/api/attendees/${f.event.id}/${ticketId}/form-responses`,
      headers: token(owner),
    });
    expect(attendeeResp.statusCode).toBe(200);
    expect(attendeeResp.json().responses).toEqual([
      {
        fieldId,
        label: "Company",
        fieldType: "text",
        value: "Tiket Labs",
      },
    ]);

    const passResp = await app.inject({
      url: `/api/tickets/${ticketId}`,
      headers: token(buyer),
    });
    expect(passResp.statusCode).toBe(200);
    expect(passResp.json().responses).toEqual([
      { label: "Company", value: "Tiket Labs" },
    ]);
  });

  test("quoteOrder works without auth (guest) and with auth, applying coupons and keeping createOrder authenticated", async () => {
    const f = await fixture("500.00", 10);
    await db.insert(coupons).values([
      {
        eventId: f.event.id,
        code: "SAVE100",
        kind: "fixed",
        value: 10000,
        isActive: true,
      },
      {
        eventId: f.event.id,
        code: "EXPIRED",
        kind: "fixed",
        value: 5000,
        isActive: true,
        endsAt: new Date(Date.now() - 60_000),
      },
    ]);

    const guestQuote = await app.inject({
      method: "POST",
      url: "/api/orders/quote",
      payload: {
        eventId: f.event.id,
        code: "save100",
        ticketTypeId: f.tier.id,
      },
    });
    expect(guestQuote.statusCode).toBe(200);
    const guestBody = guestQuote.json();
    expect(guestBody.totalPaise).toBe(40000);
    expect(guestBody.currency).toBe("INR");
    expect(guestBody.lines[0]).toMatchObject({
      ticketTypeId: f.tier.id,
      unitPricePaise: 50000,
      discountPaise: 10000,
      totalPaise: 40000,
      passFeeToCustomer: true,
    });
    expect(guestBody.coupon).toMatchObject({
      code: "SAVE100",
      kind: "fixed",
      value: 10000,
    });

    const invalidCouponQuote = await app.inject({
      method: "POST",
      url: "/api/orders/quote",
      payload: {
        eventId: f.event.id,
        code: "EXPIRED",
        ticketTypeId: f.tier.id,
      },
    });
    expect(invalidCouponQuote.statusCode).toBe(400);

    const authQuote = await app.inject({
      method: "POST",
      url: "/api/orders/quote",
      headers: token(buyer),
      payload: {
        eventId: f.event.id,
        ticketTypeId: f.tier.id,
      },
    });
    expect(authQuote.statusCode).toBe(200);
    expect(authQuote.json().totalPaise).toBe(50000);
    expect(authQuote.json().coupon).toBeNull();

    const unauthCreate = await app.inject({
      method: "POST",
      url: "/api/orders",
      headers: { "idempotency-key": randomUUID() },
      payload: f.body,
    });
    expect(unauthCreate.statusCode).toBe(401);
  });

  test("order and quote endpoints accept the flat payload and reject legacy purchases", async () => {
    const f = await fixture("0.00", 10);
    const legacy = {
      eventId: f.event.id,
      purchases: [{ ticketTypeId: f.tier.id }],
    };
    const legacyQuote = await app.inject({
      method: "POST",
      url: "/api/orders/quote",
      payload: legacy,
    });
    expect(legacyQuote.statusCode).toBe(400);
    const legacyCreate = await app.inject({
      method: "POST",
      url: "/api/orders",
      headers: { ...token(buyer), "idempotency-key": randomUUID() },
      payload: legacy,
    });
    expect(legacyCreate.statusCode).toBe(400);
    const missingTier = await app.inject({
      method: "POST",
      url: "/api/orders/quote",
      payload: { eventId: f.event.id },
    });
    expect(missingTier.statusCode).toBe(400);

    const flatQuote = await app.inject({
      method: "POST",
      url: "/api/orders/quote",
      payload: { ...f.body, formResponses: [] },
    });
    expect(flatQuote.statusCode).toBe(200);
    const flatCreate = await app.inject({
      method: "POST",
      url: "/api/orders",
      headers: { ...token(buyer), "idempotency-key": randomUUID() },
      payload: { ...f.body, formResponses: [] },
    });
    expect(flatCreate.statusCode).toBe(201);
  });

  test("a user cannot register twice for one event while a live ticket exists", async () => {
    for (const status of ["active", "pending_approval", "used"] as const) {
      const f = await fixture("0.00", 10);
      const order = await createCheckout(f.body, buyer, randomUUID());
      const ticket = (await checkoutStatus(order.id, buyer)).tickets[0]!;
      await db.update(tickets).set({ status }).where(eq(tickets.id, ticket.id));
      const attempt = createCheckout(f.body, buyer, randomUUID());
      await expect(attempt).rejects.toMatchObject({
        statusCode: 409,
        message: "You are already registered for this event.",
      });
      const quoteAttempt = await app.inject({
        method: "POST",
        url: "/api/orders/quote",
        headers: token(buyer),
        payload: f.body,
      });
      expect(quoteAttempt.statusCode).toBe(409);
      const http = await app.inject({
        method: "POST",
        url: "/api/orders",
        headers: { ...token(buyer), "idempotency-key": randomUUID() },
        payload: f.body,
      });
      expect(http.statusCode).toBe(409);
    }
    const paid = await fixture("100.00", 10);
    const held = await createCheckout(paid.body, buyer, randomUUID());
    expect((await checkoutStatus(held.id, buyer)).tickets[0]?.status).toBe(
      "pending",
    );
    await expect(
      createCheckout(paid.body, buyer, randomUUID()),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: "You are already registered for this event.",
    });
  });

  test("a user whose earlier ticket was cancelled or refunded can register again", async () => {
    for (const status of ["cancelled", "refunded"] as const) {
      const f = await fixture("0.00", 10);
      const first = await createCheckout(f.body, buyer, randomUUID());
      const ticket = (await checkoutStatus(first.id, buyer)).tickets[0]!;
      await db.update(tickets).set({ status }).where(eq(tickets.id, ticket.id));
      const second = await createCheckout(f.body, buyer, randomUUID());
      expect(second.id).not.toBe(first.id);
      expect((await checkoutStatus(second.id, buyer)).tickets[0]?.status).toBe(
        "active",
      );
    }
  });
  test("attendee refund request requires organizer approval before refund is queued", async () => {
    const f = await fixture("250.00", 5);
    const order = await createCheckout(f.body, buyer, randomUUID());
    await capture(order.id);
    const state = await checkoutStatus(order.id, buyer);
    const tId = state.tickets[0]!.id;

    // Direct cancel must be rejected for paid tickets
    const cancelRes = await app.inject({
      method: "POST",
      url: `/api/tickets/${tId}/cancel`,
      headers: token(buyer),
    });
    expect(cancelRes.statusCode).toBe(400);

    // Attendee submits refund request
    const reqRes = await app.inject({
      method: "POST",
      url: `/api/tickets/${tId}/refund-request`,
      headers: token(buyer),
      payload: { reason: "Plans changed" },
    });
    expect(reqRes.statusCode).toBe(201);
    const reqBody = reqRes.json();
    expect(reqBody.status).toBe("pending");
    expect(reqBody.amount).toBe("250.00");

    // Duplicate refund request returns 409
    const dupRes = await app.inject({
      method: "POST",
      url: `/api/tickets/${tId}/refund-request`,
      headers: token(buyer),
      payload: {},
    });
    expect(dupRes.statusCode).toBe(409);

    // Unauthorized decision returns 403
    const unauthDecision = await app.inject({
      method: "POST",
      url: `/api/commerce/${f.event.id}/refund-requests/${reqBody.id}/decision`,
      headers: token(stranger),
      payload: { decision: "approve" },
    });
    expect(unauthDecision.statusCode).toBe(403);

    // Organizer approves refund request
    const approveRes = await app.inject({
      method: "POST",
      url: `/api/commerce/${f.event.id}/refund-requests/${reqBody.id}/decision`,
      headers: token(owner),
      payload: { decision: "approve" },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.json().refundRequest.status).toBe("approved");

    await processRefunds();
    const afterRefund = await checkoutStatus(order.id, buyer);
    expect(afterRefund.order?.paymentStatus).toBe("refunded");
    expect(afterRefund.tickets[0]?.status).toBe("refunded");
  });
});
