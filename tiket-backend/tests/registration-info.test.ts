import { describe, expect, test } from "bun:test";
import {
  buildRegistrationPayload,
  deriveRegistrationStatus,
  redactLocation,
  type OrderItemRow,
  type OrderRow,
  type RegistrationRows,
  type RegistrationStatus,
  type RegistrationTicketStatus,
  type TicketRow,
} from "../src/services/registration-info.service";

const NOW = new Date("2026-03-01T10:00:00.000Z");

function item(overrides: Partial<OrderItemRow> = {}): OrderItemRow {
  return {
    ticketId: "t1",
    name: "General",
    unitPricePaise: 100000,
    discountPaise: 0,
    ticketTaxPaise: 0,
    platformFeePaise: 0,
    feeTaxPaise: 0,
    gatewayFeePaise: 0,
    passFeeToCustomer: true,
    ...overrides,
  };
}

function order(overrides: Partial<OrderRow> = {}): OrderRow {
  return {
    id: "abcdef12-0000-0000-0000-000000000000",
    createdAt: NOW,
    registrationStatus: "confirmed",
    paymentStatus: "success",
    totalPaise: 100000,
    currency: "INR",
    paymentProvider: "razorpay",
    paymentId: "pay_123",
    paidAt: NOW,
    couponCode: null,
    items: [item()],
    refunds: [],
    ...overrides,
  };
}

function ticket(overrides: Partial<TicketRow> = {}): TicketRow {
  return {
    id: "t1",
    orderId: "abcdef12-0000-0000-0000-000000000000",
    orderRegistrationStatus: "confirmed",
    ticketTypeName: "General",
    code: "TKT-001",
    holderName: "Asha",
    status: "active",
    checkedInAt: null,
    pendingTransferTo: null,
    refundRequest: null,
    responses: [],
    ...overrides,
  };
}

function rows(overrides: Partial<RegistrationRows> = {}): RegistrationRows {
  return {
    eventId: "event-1",
    locationType: "offline",
    locationDetails: {
      name: "Hall A",
      address: "1 MG Road",
      city: "Kochi",
      state: "Kerala",
      link: "https://meet.example.com/abc",
    },
    tickets: [ticket()],
    orders: [order()],
    ...overrides,
  };
}

describe("deriveRegistrationStatus", () => {
  const cases: Array<{
    name: string;
    tickets: Array<{
      status: RegistrationTicketStatus;
      orderRegistrationStatus: RegistrationStatus;
    }>;
    orders: RegistrationStatus[];
    expected: RegistrationStatus;
  }> = [
    {
      name: "an active ticket on a confirmed order",
      tickets: [{ status: "active", orderRegistrationStatus: "confirmed" }],
      orders: ["confirmed"],
      expected: "confirmed",
    },
    {
      name: "a used ticket on a confirmed order",
      tickets: [{ status: "used", orderRegistrationStatus: "confirmed" }],
      orders: ["confirmed"],
      expected: "confirmed",
    },
    {
      name: "a transferred-in ticket with no order of the user's own",
      tickets: [{ status: "active", orderRegistrationStatus: "confirmed" }],
      orders: [],
      expected: "confirmed",
    },
    {
      name: "confirmed beats a cancelled order",
      tickets: [
        { status: "active", orderRegistrationStatus: "confirmed" },
        { status: "cancelled", orderRegistrationStatus: "cancelled" },
      ],
      orders: ["cancelled", "confirmed"],
      expected: "confirmed",
    },
    {
      name: "a pending approval order",
      tickets: [
        { status: "pending_approval", orderRegistrationStatus: "pending_approval" },
      ],
      orders: ["pending_approval"],
      expected: "pending_approval",
    },
    {
      name: "refund pending",
      tickets: [{ status: "active", orderRegistrationStatus: "refund_pending" }],
      orders: ["refund_pending"],
      expected: "refund_pending",
    },
    {
      name: "a declined order",
      tickets: [{ status: "cancelled", orderRegistrationStatus: "declined" }],
      orders: ["declined"],
      expected: "declined",
    },
    {
      name: "only cancelled",
      tickets: [{ status: "cancelled", orderRegistrationStatus: "cancelled" }],
      orders: ["cancelled"],
      expected: "cancelled",
    },
  ];

  for (const c of cases) {
    test(c.name, () => {
      expect(
        deriveRegistrationStatus(
          c.tickets,
          c.orders.map((registrationStatus) => ({ registrationStatus })),
        ),
      ).toBe(c.expected);
    });
  }
});

describe("redactLocation", () => {
  const details = {
    name: "Hall A",
    address: "1 MG Road",
    city: "Kochi",
    state: "Kerala",
    country: "IN",
    link: "https://meet.example.com/abc",
    placeId: "p1",
    lat: 9.9,
    lng: 76.2,
  };

  test("returns everything for a confirmed attendee", () => {
    const location = redactLocation("confirmed", "hybrid", details);
    expect(location.details?.address).toBe("1 MG Road");
    expect(location.details?.link).toBe("https://meet.example.com/abc");
    expect(location.details?.lat).toBe(9.9);
  });

  for (const status of [
    "pending_approval",
    "declined",
    "cancelled",
    "refund_pending",
  ] as const) {
    test(`hides venue, address and link when ${status}`, () => {
      const location = redactLocation(status, "hybrid", details);
      expect(location.details).toEqual({
        name: null,
        address: null,
        city: "Kochi",
        state: "Kerala",
        country: "IN",
        link: null,
        placeId: null,
        lat: null,
        lng: null,
      });
    });
  }

  test("handles missing and JSON-string details", () => {
    expect(redactLocation("confirmed", "online", null).details).toBeNull();
    expect(
      redactLocation("confirmed", "offline", JSON.stringify(details)).details
        ?.address,
    ).toBe("1 MG Road");
  });
});

describe("buildRegistrationPayload", () => {
  test("a paid order reports reference, provider and transaction", () => {
    const payload = buildRegistrationPayload(rows());
    const [o] = payload.orders;
    expect(payload.status).toBe("confirmed");
    expect(o?.reference).toBe("ABCDEF12");
    expect(o?.paymentProvider).toBe("razorpay");
    expect(o?.transactionId).toBe("pay_123");
    expect(o?.paidAt).toBe(NOW.toISOString());
    expect(o?.isFree).toBe(false);
  });

  test("total equals subtotal minus discount plus tax plus fees", () => {
    const payload = buildRegistrationPayload(
      rows({
        orders: [
          order({
            totalPaise: 100000 - 10000 + 8100 + 4000 + 720 + 2000,
            items: [
              item({
                discountPaise: 10000,
                ticketTaxPaise: 8100,
                platformFeePaise: 4000,
                feeTaxPaise: 720,
                gatewayFeePaise: 2000,
              }),
            ],
          }),
        ],
      }),
    );
    const totals = payload.orders[0]!.totals;
    expect(totals.subtotalPaise).toBe(100000);
    expect(totals.discountPaise).toBe(10000);
    expect(totals.taxPaise).toBe(8100);
    expect(totals.feesPaise).toBe(6720);
    expect(totals.totalPaise).toBe(
      totals.subtotalPaise -
        totals.discountPaise +
        totals.taxPaise +
        totals.feesPaise,
    );
    expect(payload.orders[0]!.items[0]!.totalPaise).toBe(totals.totalPaise);
  });

  test("fees the organizer absorbs are zeroed", () => {
    const payload = buildRegistrationPayload(
      rows({
        orders: [
          order({
            items: [
              item({
                passFeeToCustomer: false,
                platformFeePaise: 4000,
                feeTaxPaise: 720,
                gatewayFeePaise: 2000,
              }),
            ],
          }),
        ],
      }),
    );
    const line = payload.orders[0]!.items[0]!;
    expect(line.platformFeePaise).toBe(0);
    expect(line.feeTaxPaise).toBe(0);
    expect(line.gatewayFeePaise).toBe(0);
    expect(payload.orders[0]!.totals.feesPaise).toBe(0);
    expect(payload.orders[0]!.totals.totalPaise).toBe(100000);
  });

  test("a free order hides provider and transaction", () => {
    const payload = buildRegistrationPayload(
      rows({
        orders: [
          order({
            totalPaise: 0,
            paymentProvider: "razorpay",
            paymentId: "pay_x",
            paymentStatus: "pending",
            items: [item({ unitPricePaise: 0 })],
          }),
        ],
      }),
    );
    const o = payload.orders[0]!;
    expect(o.isFree).toBe(true);
    expect(o.paymentProvider).toBeNull();
    expect(o.transactionId).toBeNull();
    expect(o.paidAt).toBeNull();
    expect(o.totals.netPaidPaise).toBe(0);
  });

  test("only processed refunds count toward refundedPaise and net paid", () => {
    const refund = (
      id: string,
      status: "processed" | "processing" | "failed" | "uncertain",
      amountPaise: number,
    ) => ({
      id,
      amountPaise,
      status,
      createdAt: NOW,
      providerRefundId: `rfnd_${id}`,
    });
    const payload = buildRegistrationPayload(
      rows({
        orders: [
          order({
            paymentStatus: "partially_refunded",
            refunds: [
              refund("a", "processed", 30000),
              refund("b", "processing", 20000),
              refund("c", "failed", 10000),
              refund("d", "uncertain", 5000),
            ],
          }),
        ],
      }),
    );
    const o = payload.orders[0]!;
    expect(o.totals.refundedPaise).toBe(30000);
    expect(o.totals.netPaidPaise).toBe(70000);
    expect(o.refunds).toHaveLength(4);
  });

  test("an unpaid order has zero net paid and no paid date", () => {
    const payload = buildRegistrationPayload(
      rows({ orders: [order({ paymentStatus: "pending" })] }),
    );
    expect(payload.orders[0]!.totals.netPaidPaise).toBe(0);
    expect(payload.orders[0]!.paidAt).toBeNull();
  });

  test("empty and null answers are dropped", () => {
    const payload = buildRegistrationPayload(
      rows({
        tickets: [
          ticket({
            responses: [
              { fieldId: "f1", label: "College", value: "  NIT  " },
              { fieldId: "f2", label: "Phone", value: "" },
              { fieldId: "f3", label: "Diet", value: null },
              { fieldId: "f4", label: "Notes", value: "   " },
            ],
          }),
        ],
      }),
    );
    expect(payload.tickets[0]!.responses).toEqual([
      { fieldId: "f1", label: "College", value: "NIT" },
    ]);
  });

  test("refund request amount is converted to paise", () => {
    const payload = buildRegistrationPayload(
      rows({
        tickets: [
          ticket({
            refundRequest: {
              id: "rr1",
              status: "pending",
              amount: "1000.50",
              createdAt: NOW,
            },
          }),
        ],
      }),
    );
    expect(payload.tickets[0]!.refundRequest?.amountPaise).toBe(100050);
  });

  test("redacts location when the registration is pending approval", () => {
    const payload = buildRegistrationPayload(
      rows({
        tickets: [
          ticket({
            status: "pending_approval",
            orderRegistrationStatus: "pending_approval",
          }),
        ],
        orders: [order({ registrationStatus: "pending_approval" })],
      }),
    );
    expect(payload.status).toBe("pending_approval");
    expect(payload.location.details?.address).toBeNull();
    expect(payload.location.details?.link).toBeNull();
    expect(payload.location.details?.city).toBe("Kochi");
  });

  test("never exposes internal or other-user fields", () => {
    const json = JSON.stringify(buildRegistrationPayload(rows()));
    for (const forbidden of [
      "organizerNetPaise",
      "platformFeeBps",
      "pricingPolicy",
      "idempotencyKey",
      "requestHash",
      "paymentIntentId",
      "commandKey",
      "reason",
    ]) {
      expect(json).not.toContain(forbidden);
    }
  });
});
