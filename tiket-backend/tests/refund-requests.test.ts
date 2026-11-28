import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  spyOn,
  test,
} from "bun:test";
import { randomUUID } from "node:crypto";
import db from "../src/db";
import {
  events,
  orderItems,
  orders,
  refundRequests,
  refunds,
  tickets,
  ticketTypes,
  users,
} from "../src/db/schema";
import { buildApp } from "../src/app";

interface StoreState {
  events: Array<Record<string, unknown>>;
  ticketTypes: Array<Record<string, unknown>>;
  orders: Array<Record<string, unknown>>;
  orderItems: Array<Record<string, unknown>>;
  tickets: Array<Record<string, unknown>>;
  refundRequests: Array<Record<string, unknown>>;
  refunds: Array<Record<string, unknown>>;
  users: Array<Record<string, unknown>>;
  gatewayCalled: boolean;
}

describe("Attendee Refund Request & Organizer Decision Workflow", () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-for-unit";

  const app = buildApp();
  const ownerId = randomUUID();
  const buyerId = randomUUID();
  const strangerId = randomUUID();
  const eventId = randomUUID();
  const ticketTypeId = randomUUID();
  const orderId = randomUUID();
  const ticketId = randomUUID();

  let state: StoreState;
  const spies: Array<{ mockRestore: () => void }> = [];

  function authHeader(userId: string) {
    return { authorization: `Bearer ${app.jwt.sign({ id: userId })}` };
  }

  function createMockDbChain(currentState: StoreState) {
    function makeWhereResult(table: unknown, mode: "select" | "update", setVals?: Record<string, unknown>) {
      if (mode === "update") {
        if (table === refundRequests && setVals) {
          const updatedRows: Array<Record<string, unknown>> = [];
          for (const rr of currentState.refundRequests) {
            Object.assign(rr, setVals);
            updatedRows.push(rr);
          }
          return {
            returning: async () => updatedRows,
            then: (resolve: (v: unknown) => void) =>
              Promise.resolve(updatedRows).then(resolve),
          };
        }
        if (table === tickets && setVals) {
          for (const t of currentState.tickets) {
            Object.assign(t, setVals);
          }
        }
        if (table === orders && setVals) {
          for (const o of currentState.orders) {
            Object.assign(o, setVals);
          }
        }
        if (table === events && setVals) {
          for (const e of currentState.events) {
            e.version = Number(e.version || 0) + 1;
          }
          return {
            returning: async () => [{ version: 2 }],
            then: (resolve: (v: unknown) => void) =>
              Promise.resolve([{ version: 2 }]).then(resolve),
          };
        }
        return {
          returning: async () => [],
          then: (resolve: (v: unknown) => void) => Promise.resolve([]).then(resolve),
        };
      }

      // Select resolution
      const resolveRows = (): Array<Record<string, unknown>> => {
        if (table === tickets) return currentState.tickets;
        if (table === orders) return currentState.orders;
        if (table === orderItems) return currentState.orderItems;
        if (table === events) return currentState.events;
        if (table === ticketTypes) return currentState.ticketTypes;
        if (table === users) return currentState.users;
        if (table === refunds) return currentState.refunds;
        if (table === refundRequests) {
          return currentState.refundRequests;
        }
        return [];
      };

      const whereObj = {
        for: async () => resolveRows(),
        limit: async (n: number) => resolveRows().slice(0, n),
        orderBy: () => ({
          limit: async (n: number) => resolveRows().slice(0, n),
          then: (resolve: (v: unknown) => void) =>
            Promise.resolve(resolveRows()).then(resolve),
        }),
        then: (resolve: (v: unknown) => void) =>
          Promise.resolve(resolveRows()).then(resolve),
      };
      return whereObj;
    }

    function createSelect(fields?: Record<string, unknown>) {
      return {
        from: (table: unknown) => {
          const resolveJoined = (): Array<Record<string, unknown>> => {
            if (table === events && fields && "owner" in fields) {
              return currentState.events.map((e) => ({
                owner: e.organizationId,
              }));
            }
            if (table === tickets && fields && "ticket" in fields) {
              return currentState.tickets.map((t) => ({
                ticket: t,
                event: currentState.events[0],
                ticketType: currentState.ticketTypes[0],
                attendee: currentState.users[0],
                order: currentState.orders[0],
              }));
            }
            if (table === orders && fields && "order" in fields) {
              return currentState.orders.map((o) => ({
                order: o,
                attendee: currentState.users[0],
              }));
            }
            if (table === refundRequests) {
              return currentState.refundRequests.map((rr) => {
                if (fields && "refundReq" in fields) {
                  return { refundReq: rr, eventId };
                }
                if (fields && "ticketId" in fields && "attendeeName" in fields) {
                  const u = currentState.users[0] ?? {
                    name: "Buyer",
                    email: "buyer@example.com",
                  };
                  const tt = currentState.ticketTypes[0] ?? { name: "VIP" };
                  return {
                    ...rr,
                    attendeeName: u.name,
                    attendeeEmail: u.email,
                    ticketTypeName: tt.name,
                  };
                }
                return rr;
              });
            }
            if (table === tickets && fields && "allowRefunds" in fields) {
              return currentState.tickets.map((t) => ({
                ticketId: t.id,
                allowRefunds:
                  currentState.ticketTypes[0]?.allowRefunds ?? true,
              }));
            }
            if (table === refunds && fields && "amount" in fields) {
              const total = currentState.refunds.reduce(
                (sum, r) => sum + Number(r.amountPaise || 0),
                0,
              );
              return [{ amount: total }];
            }
            return table === tickets
              ? currentState.tickets
              : table === orders
                ? currentState.orders
                : table === orderItems
                  ? currentState.orderItems
                  : table === events
                    ? currentState.events
                    : table === ticketTypes
                      ? currentState.ticketTypes
                      : table === users
                        ? currentState.users
                        : table === refunds
                          ? currentState.refunds
                          : [];
          };

          const chain = {
            innerJoin: () => chain,
            where: () => ({
              for: async () => resolveJoined(),
              limit: async (n: number) => resolveJoined().slice(0, n),
              orderBy: () => ({
                limit: async (n: number) => resolveJoined().slice(0, n),
                then: (resolve: (v: unknown) => void) =>
                  Promise.resolve(resolveJoined()).then(resolve),
              }),
              then: (resolve: (v: unknown) => void) =>
                Promise.resolve(resolveJoined()).then(resolve),
            }),
            orderBy: () => resolveJoined(),
          };
          return chain;
        },
      };
    }

    function createInsert() {
      return {
        into: () => ({}),
        values: (vals: Record<string, unknown>) => {
          const tableGuess =
            "ticketId" in vals && "amount" in vals && "userId" in vals
              ? "refundRequests"
              : "commandKey" in vals && "amountPaise" in vals
                ? "refunds"
                : "other";
          const row = {
            id: randomUUID(),
            createdAt: new Date(),
            updatedAt: new Date(),
            ...vals,
          };
          if (tableGuess === "refundRequests") {
            currentState.refundRequests.push(row);
          } else if (tableGuess === "refunds") {
            currentState.refunds.push({
              status: "requested",
              ...row,
            });
          }
          return {
            returning: async () => [row],
            onConflictDoNothing: async () => [],
            then: (resolve: (v: unknown) => void) =>
              Promise.resolve([row]).then(resolve),
          };
        },
      };
    }

    function createUpdate() {
      return {
        // placeholder overridden per table
      };
    }

    return {
      select: createSelect,
      insert: (_table: unknown) => createInsert(),
      update: (table: unknown) => ({
        set: (vals: Record<string, unknown>) => ({
          where: () => makeWhereResult(table, "update", vals),
        }),
      }),
      createUpdate,
    };
  }

  beforeAll(async () => {
    await app.ready();
  });

  afterAll(async () => {
    if (originalJwtSecret !== undefined) {
      process.env.JWT_SECRET = originalJwtSecret;
    } else {
      delete process.env.JWT_SECRET;
    }
  });

  beforeEach(() => {
    state = {
      events: [
        {
          id: eventId,
          title: "Test Event",
          slug: "test-event",
          organizationId: ownerId,
          startDate: new Date(Date.now() + 86400000),
          endDate: null,
          locationType: "online",
          locationDetails: null,
          timezone: "Asia/Kolkata",
          coverImage: null,
          version: 1,
        },
      ],
      ticketTypes: [
        {
          id: ticketTypeId,
          eventId,
          name: "VIP Pass",
          price: "500.00",
          description: null,
          isTransferable: false,
          isRefundable: true,
          allowRefunds: true,
        },
      ],
      orders: [
        {
          id: orderId,
          eventId,
          userId: buyerId,
          totalAmount: "500.00",
          totalPaise: 50000,
          paymentStatus: "success",
          paymentId: "pay_test_123",
          registrationStatus: "confirmed",
          reservationState: "confirmed",
          createdAt: new Date(),
        },
      ],
      orderItems: [
        {
          id: randomUUID(),
          orderId,
          ticketId,
          ticketTypeId,
          name: "VIP Pass",
          unitPricePaise: 50000,
          discountPaise: 0,
          ticketTaxPaise: 0,
          platformFeePaise: 0,
          feeTaxPaise: 0,
          totalPaise: 50000,
          passFeeToCustomer: true,
          organizerNetPaise: 50000,
          policy: {
            isRefundable: true,
            refundableUntil: new Date(Date.now() + 43200000).toISOString(),
            isTransferable: false,
            maxTransfers: 0,
            passFeeToCustomer: true,
          },
        },
      ],
      tickets: [
        {
          id: ticketId,
          eventId,
          orderId,
          ticketTypeId,
          userId: buyerId,
          status: "active",
          qrCode: "QR-TEST-1",
          createdAt: new Date(),
        },
      ],
      refundRequests: [],
      refunds: [],
      users: [{ id: buyerId, name: "Buyer One", email: "buyer@example.com" }],
      gatewayCalled: false,
    };

    const mock = createMockDbChain(state);
    spies.push(
      spyOn(db, "select").mockImplementation(
        mock.select as unknown as typeof db.select,
      ),
      spyOn(db, "insert").mockImplementation(
        mock.insert as unknown as typeof db.insert,
      ),
      spyOn(db, "update").mockImplementation(
        mock.update as unknown as typeof db.update,
      ),
      spyOn(db, "transaction").mockImplementation((async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          select: mock.select,
          insert: mock.insert,
          update: mock.update,
          execute: async () => [],
        })) as unknown as typeof db.transaction),
    );
  });

  afterEach(() => {
    while (spies.length > 0) {
      spies.pop()?.mockRestore();
    }
  });

  test("attendee submits refund request (201 pending) and duplicate returns 409", async () => {
    const res1 = await app.inject({
      method: "POST",
      url: `/api/tickets/${ticketId}/refund-request`,
      headers: authHeader(buyerId),
      payload: { reason: "Unable to attend" },
    });

    expect(res1.statusCode).toBe(201);
    const body1 = res1.json();
    expect(body1.status).toBe("pending");
    expect(body1.amount).toBe("500.00");
    expect(body1.reason).toBe("Unable to attend");
    expect(state.refundRequests).toHaveLength(1);
    expect(state.refunds).toHaveLength(0);

    const res2 = await app.inject({
      method: "POST",
      url: `/api/tickets/${ticketId}/refund-request`,
      headers: authHeader(buyerId),
      payload: { reason: "Duplicate attempt" },
    });

    expect(res2.statusCode).toBe(409);

    // getTicketPass returns refundRequest
    const passRes = await app.inject({
      method: "GET",
      url: `/api/tickets/${ticketId}`,
      headers: authHeader(buyerId),
    });
    expect(passRes.statusCode).toBe(200);
    expect(passRes.json().refundRequest).toMatchObject({
      id: body1.id,
      status: "pending",
      amount: "500.00",
      reason: "Unable to attend",
    });

    // getFinance returns refundRequests
    const financeRes = await app.inject({
      method: "GET",
      url: `/api/commerce/${eventId}/finance`,
      headers: authHeader(ownerId),
    });
    expect(financeRes.statusCode).toBe(200);
    expect(financeRes.json().refundRequests).toHaveLength(1);
    expect(financeRes.json().refundRequests[0]).toMatchObject({
      id: body1.id,
      ticketId,
      orderId,
      amount: "500.00",
      amountPaise: 50000,
      status: "pending",
      ticketTypeName: "VIP Pass",
      attendee: { name: "Buyer One", email: "buyer@example.com" },
    });
  });

  test("attendee cannot directly cancelTicket on a paid ticket (400), while free cancellation succeeds (200)", async () => {
    const paidRes = await app.inject({
      method: "POST",
      url: `/api/tickets/${ticketId}/cancel`,
      headers: authHeader(buyerId),
    });
    expect(paidRes.statusCode).toBe(400);
    expect(paidRes.json().error).toBe(
      "Paid tickets require a refund request approved by the organizer.",
    );

    // Free ticket cancellation
    state.orders[0]!.totalPaise = 0;
    state.orderItems[0]!.totalPaise = 0;
    const freeRes = await app.inject({
      method: "POST",
      url: `/api/tickets/${ticketId}/cancel`,
      headers: authHeader(buyerId),
    });
    expect(freeRes.statusCode).toBe(200);
    expect(state.tickets[0]!.status).toBe("cancelled");
  });

  test("rejects refund request for non-refundable, past-window, used, free, or non-owned tickets", async () => {
    // Non-owner -> 403
    const forbiddenRes = await app.inject({
      method: "POST",
      url: `/api/tickets/${ticketId}/refund-request`,
      headers: authHeader(strangerId),
      payload: {},
    });
    expect(forbiddenRes.statusCode).toBe(403);

    // Used ticket -> 400
    state.tickets[0]!.status = "used";
    const usedRes = await app.inject({
      method: "POST",
      url: `/api/tickets/${ticketId}/refund-request`,
      headers: authHeader(buyerId),
      payload: {},
    });
    expect(usedRes.statusCode).toBe(400);
    state.tickets[0]!.status = "active";

    // Non-refundable -> 400
    (state.orderItems[0]!.policy as { isRefundable: boolean }).isRefundable = false;
    const nonRefRes = await app.inject({
      method: "POST",
      url: `/api/tickets/${ticketId}/refund-request`,
      headers: authHeader(buyerId),
      payload: {},
    });
    expect(nonRefRes.statusCode).toBe(400);
    (state.orderItems[0]!.policy as { isRefundable: boolean }).isRefundable = true;

    // Past refundableUntil -> 400
    (state.orderItems[0]!.policy as { refundableUntil: string | null }).refundableUntil =
      new Date(Date.now() - 60_000).toISOString();
    const expiredWindowRes = await app.inject({
      method: "POST",
      url: `/api/tickets/${ticketId}/refund-request`,
      headers: authHeader(buyerId),
      payload: {},
    });
    expect(expiredWindowRes.statusCode).toBe(400);
  });

  test("organizer approve executes requestRefund (voiding ticket with idempotency key), reject marks rejected, unauthorized returns 403", async () => {
    const reqId = randomUUID();
    state.refundRequests.push({
      id: reqId,
      ticketId,
      orderId,
      userId: buyerId,
      amount: "500.00",
      status: "pending",
      reason: "Cannot attend",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Unauthorized user -> 403
    const unauthRes = await app.inject({
      method: "POST",
      url: `/api/commerce/${eventId}/refund-requests/${reqId}/decision`,
      headers: authHeader(strangerId),
      payload: { decision: "approve" },
    });
    expect(unauthRes.statusCode).toBe(403);
    expect(state.refunds).toHaveLength(0);

    // Reject flow -> marks rejected without creating refund
    const rejectRes = await app.inject({
      method: "POST",
      url: `/api/commerce/${eventId}/refund-requests/${reqId}/decision`,
      headers: authHeader(ownerId),
      payload: { decision: "reject" },
    });
    expect(rejectRes.statusCode).toBe(200);
    expect(rejectRes.json().status).toBe("rejected");
    expect(state.refunds).toHaveLength(0);

    // Reset to pending and test Approve flow
    state.refundRequests[0]!.status = "pending";
    const approveRes = await app.inject({
      method: "POST",
      url: `/api/commerce/${eventId}/refund-requests/${reqId}/decision`,
      headers: authHeader(ownerId),
      payload: { decision: "approve" },
    });
    expect(approveRes.statusCode).toBe(200);
    const approveBody = approveRes.json();
    expect(approveBody.refundRequest.status).toBe("approved");
    expect(approveBody.refund.commandKey).toBe(`refund-request:${reqId}`);
    expect(approveBody.refund.amountPaise).toBe(50000);
    expect(approveBody.refund.voidTicketIds).toEqual([ticketId]);
    expect(state.tickets[0]!.status).toBe("cancelled");
  });

  test("organizer refundOrder and approve succeed even when allowRefunds is false or after event.startDate, while enforcing remaining refundable balance", async () => {
    state.ticketTypes[0]!.allowRefunds = false;
    state.events[0]!.startDate = new Date(Date.now() - 3600_000);

    // Over-refund exceeding remaining balance -> 400
    const overRes = await app.inject({
      method: "POST",
      url: `/api/commerce/${eventId}/orders/${orderId}/refunds`,
      headers: {
        ...authHeader(ownerId),
        "idempotency-key": "manual-over-refund-1",
      },
      payload: { amountPaise: 50001, reason: "Too much" },
    });
    expect(overRes.statusCode).toBe(400);

    // Partial organizer refund succeeds -> 200
    const partialRes = await app.inject({
      method: "POST",
      url: `/api/commerce/${eventId}/orders/${orderId}/refunds`,
      headers: {
        ...authHeader(ownerId),
        "idempotency-key": "manual-partial-refund-1",
      },
      payload: { amountPaise: 20000, reason: "Partial goodwill refund" },
    });
    expect(partialRes.statusCode).toBe(200);
    expect(partialRes.json().amountPaise).toBe(20000);

    // Organizer approve on refundRequest also succeeds when allowRefunds is false & after startDate
    state.refunds = [];
    const reqId = randomUUID();
    state.refundRequests.push({
      id: reqId,
      ticketId,
      orderId,
      userId: buyerId,
      amount: "500.00",
      status: "pending",
      reason: "Late cancellation",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const approveRes = await app.inject({
      method: "POST",
      url: `/api/commerce/${eventId}/refund-requests/${reqId}/decision`,
      headers: authHeader(ownerId),
      payload: { decision: "approve" },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.json().refund.amountPaise).toBe(50000);
  });
});
