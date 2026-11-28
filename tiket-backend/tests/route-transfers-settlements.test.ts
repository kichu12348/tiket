import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import {
  platformGateway,
  setTestGateway,
  setTestSdk,
  RazorpayGatewayAdapter,
} from "../src/services/gateway.service";
import { queueRefund } from "../src/services/refund.service";
import { calculateFinanceSummary } from "../src/controllers/commerce.controller";
import type { Database, Transaction } from "../src/db/types";
import { orders, orderItems, refunds, payoutRequests } from "../src/db/schema";

describe("Standard Razorpay Gateway, Refunds & Custodial Ledger Guards", () => {
  let originalKeyId: string | undefined;
  let originalKeySecret: string | undefined;
  let originalWebhookSecret: string | undefined;

  beforeEach(() => {
    originalKeyId = process.env.RAZORPAY_KEY_ID;
    originalKeySecret = process.env.RAZORPAY_KEY_SECRET;
    originalWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

    process.env.RAZORPAY_KEY_ID = "rzp_test_fixture_key";
    process.env.RAZORPAY_KEY_SECRET = "rzp_test_fixture_secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "rzp_test_webhook_secret";
  });

  afterEach(() => {
    setTestGateway(platformGateway);
    setTestSdk(null);

    if (originalKeyId !== undefined) {
      process.env.RAZORPAY_KEY_ID = originalKeyId;
    } else {
      delete process.env.RAZORPAY_KEY_ID;
    }

    if (originalKeySecret !== undefined) {
      process.env.RAZORPAY_KEY_SECRET = originalKeySecret;
    } else {
      delete process.env.RAZORPAY_KEY_SECRET;
    }

    if (originalWebhookSecret !== undefined) {
      process.env.RAZORPAY_WEBHOOK_SECRET = originalWebhookSecret;
    } else {
      delete process.env.RAZORPAY_WEBHOOK_SECRET;
    }
  });

  describe("1. Standard Razorpay Orders (No Split Transfers)", () => {
    test("creates an order with amount, currency, receipt, and notes only", async () => {
      let capturedOptions = null as Record<string, unknown> | null;
      setTestSdk({
        orders: {
          create: async (options: Record<string, unknown>) => {
            capturedOptions = options;
            return {
              id: "order_std_auto_1",
              amount: options.amount,
              currency: options.currency,
              receipt: options.receipt,
            };
          },
        },
      });

      const adapter = new RazorpayGatewayAdapter();
      const order = await adapter.createOrder(100000, "rcpt_std_001");

      expect(order.id).toBe("order_std_auto_1");
      expect(order.amount).toBe(100000);
      expect(order.currency).toBe("INR");
      expect(order.receipt).toBe("rcpt_std_001");
      expect(capturedOptions).toEqual({
        amount: 100000,
        currency: "INR",
        receipt: "rcpt_std_001",
        notes: { orderId: "rcpt_std_001" },
      });
    });
  });

  describe("2. Standard Webhook Normalization", () => {
    const adapter = new RazorpayGatewayAdapter();

    function sign(body: Buffer): string {
      return createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET!)
        .update(body)
        .digest("hex");
    }

    test("ignores Route transfer and settlement webhooks", () => {
      for (const payload of [
        {
          event: "transfer.processed",
          payload: { transfer: { entity: { id: "trf_proc_999" } } },
        },
        {
          event: "settlement.processed",
          payload: { settlement: { entity: { id: "setl_888" } } },
        },
      ]) {
        const buffer = Buffer.from(JSON.stringify(payload));
        const parsed = adapter.verifyAndParseWebhook(buffer, {
          "x-razorpay-signature": sign(buffer),
          "x-razorpay-event-id": `evt_${payload.event.replaceAll(".", "_")}`,
        });
        expect(parsed.normalizedEvent).toEqual({ kind: "ignored" });
      }
    });

    test("normalizes refund.created, refund.processed, and refund.failed", () => {
      for (const status of ["created", "processed", "failed"] as const) {
        const buffer = Buffer.from(
          JSON.stringify({
            event: `refund.${status}`,
            payload: {
              refund: {
                entity: {
                  id: `rfnd_${status}_1`,
                  payment_id: "pay_1",
                  amount: 25000,
                  status,
                  notes: { commandId: "cmd_1" },
                },
              },
            },
          }),
        );
        const parsed = adapter.verifyAndParseWebhook(buffer, {
          "x-razorpay-signature": sign(buffer),
          "x-razorpay-event-id": `evt_rfnd_${status}`,
        });
        expect(parsed.normalizedEvent).toEqual({
          kind: "refund",
          refund: {
            id: `rfnd_${status}_1`,
            payment_id: "pay_1",
            amount: 25000,
            status,
            notes: { commandId: "cmd_1" },
          },
        });
      }
    });
  });

  describe("3. Standard Refunds (No reverse_all)", () => {
    test("createRefund sends amount, receipt, and notes.commandId without reverse_all", async () => {
      let capturedPayload = null as Record<string, unknown> | null;
      setTestSdk({
        payments: {
          refund: async (_payId: string, payload: Record<string, unknown>) => {
            capturedPayload = payload;
            return {
              id: "rfnd_std_1",
              payment_id: "pay_test_std_1",
              amount: payload.amount,
              status: "processed",
              notes: payload.notes,
            };
          },
        },
      });

      const adapter = new RazorpayGatewayAdapter();
      const refund = await adapter.createRefund(
        "pay_test_std_1",
        50000,
        "cmd_std_1",
      );

      expect(refund.id).toBe("rfnd_std_1");
      expect(capturedPayload).toEqual({
        amount: 50000,
        notes: { commandId: "cmd_std_1" },
        receipt: "cmd_std_1",
      });
    });
  });

  describe("4. DB-Backed Refund Validation & Ledger Reduction", () => {
    test("throws 409 if order has no captured paymentId", async () => {
      const order = {
        id: "order_no_pay",
        eventId: "event_1",
        totalPaise: 50000,
        paymentId: null,
        currency: "INR",
      } as unknown as typeof orders.$inferSelect;

      await expect(
        queueRefund(
          {} as Transaction,
          order,
          "cmd_no_pay",
          { amountPaise: 50000, reason: "Test" },
          "user_1",
        ),
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    test("throws 400 if ticket tier allowRefunds is false", async () => {
      const order = {
        id: "order_g1_test",
        eventId: "event_g1_test",
        totalPaise: 50000,
        paymentId: "pay_g1_test",
        currency: "INR",
      } as unknown as typeof orders.$inferSelect;

      let selectCallCount = 0;
      const mockTx = {
        select: () => ({
          from: () => ({
            where: () => {
              selectCallCount++;
              if (selectCallCount === 3) {
                return [{ id: "tkt_1", orderId: order.id }];
              }
              return [];
            },
            innerJoin: () => ({
              where: () => [
                {
                  ticketId: "tkt_1",
                  allowRefunds: false,
                },
              ],
            }),
          }),
        }),
      } as unknown as Transaction;

      await expect(
        queueRefund(
          mockTx,
          order,
          "cmd_key_1",
          {
            amountPaise: 50000,
            reason: "Attendee request",
            voidTicketIds: ["tkt_1"],
          },
          "user_organizer_id",
          order.paymentId,
        ),
      ).rejects.toThrow("Refunds are not enabled for this ticket tier");
    });

    test("throws 400 if event has already started", async () => {
      const order = {
        id: "order_g2_test",
        eventId: "event_g2_test",
        totalPaise: 50000,
        paymentId: "pay_g2_test",
        currency: "INR",
      } as unknown as typeof orders.$inferSelect;

      const pastStartDate = new Date(Date.now() - 3600000);

      let selectCallCount = 0;
      const mockTx = {
        select: () => ({
          from: () => ({
            where: () => {
              selectCallCount++;
              if (selectCallCount === 3) {
                return [{ id: "tkt_2", orderId: order.id }];
              }
              if (selectCallCount >= 4) {
                return [{ startDate: pastStartDate }];
              }
              return [];
            },
            innerJoin: () => ({
              where: () => [
                {
                  ticketId: "tkt_2",
                  allowRefunds: true,
                },
              ],
            }),
          }),
        }),
      } as unknown as Transaction;

      await expect(
        queueRefund(
          mockTx,
          order,
          "cmd_key_2",
          {
            amountPaise: 50000,
            reason: "Attendee request",
            voidTicketIds: ["tkt_2"],
          },
          "user_organizer_id",
          order.paymentId,
        ),
      ).rejects.toThrow(
        "Automated refunds are disabled once the event has started",
      );
    });

    test("throws 400 when refund exceeds remaining captured amount on the order", async () => {
      const order = {
        id: "order_cap_test",
        eventId: "event_cap_test",
        totalPaise: 50000,
        paymentId: "pay_cap_test",
        currency: "INR",
      } as unknown as typeof orders.$inferSelect;

      let selectCallCount = 0;
      const mockTx = {
        select: () => ({
          from: () => ({
            where: () => {
              selectCallCount++;
              if (selectCallCount === 2) {
                return [{ amount: 30000 }];
              }
              return [];
            },
          }),
        }),
      } as unknown as Transaction;

      await expect(
        queueRefund(
          mockTx,
          order,
          "cmd_over_limit",
          { amountPaise: 20001, reason: "Too much" },
          "user_organizer_id",
          order.paymentId,
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    test("queues full refund up to order.totalPaise without Route balance holds and reduces availableToWithdrawPaise", async () => {
      const order = {
        id: "order_g_pass",
        eventId: "event_g_pass",
        totalPaise: 50000,
        paymentId: "pay_g_pass",
        currency: "INR",
        registrationStatus: "confirmed",
      } as unknown as typeof orders.$inferSelect;

      const futureStartDate = new Date(Date.now() + 86400000);
      let selectCallCount = 0;

      const mockTx = {
        select: () => ({
          from: () => ({
            where: () => {
              selectCallCount++;
              if (selectCallCount === 2) {
                return [{ amount: 0 }];
              }
              if (selectCallCount === 3) {
                return [{ id: "tkt_pass", orderId: order.id }];
              }
              if (selectCallCount === 4) {
                return [{ startDate: futureStartDate }];
              }
              return [];
            },
            innerJoin: () => ({
              where: () => [
                {
                  ticketId: "tkt_pass",
                  allowRefunds: true,
                },
              ],
            }),
          }),
        }),
        insert: () => ({
          values: (vals: Record<string, unknown>) => ({
            returning: () => [{ id: "rfnd_queued_1", ...vals }],
          }),
        }),
        update: () => ({
          set: () => ({
            where: () => ({
              returning: () => [{ version: 1 }],
            }),
          }),
        }),
      } as unknown as Transaction;

      const result = await queueRefund(
        mockTx,
        order,
        "cmd_key_pass",
        {
          amountPaise: 50000,
          reason: "Attendee request",
          voidTicketIds: ["tkt_pass"],
        },
        "user_organizer_id",
        order.paymentId,
      );

      expect(result).toBeDefined();
      expect(result.orderId).toBe(order.id);
      expect(result.amountPaise).toBe(50000);

      const ledgerDb = {
        select: () => ({
          from: (table: unknown) => ({
            where: () => {
              if (table === orders) {
                return [
                  { id: order.id, eventId: order.eventId, totalPaise: 50000 },
                ];
              }
              if (table === orderItems) {
                return [
                  {
                    orderId: order.id,
                    unitPricePaise: 50000,
                    discountPaise: 0,
                    platformFeePaise: 0,
                    ticketTaxPaise: 0,
                    feeTaxPaise: 0,
                    organizerNetPaise: 50000,
                  },
                ];
              }
              if (table === refunds) {
                return [
                  {
                    orderId: order.id,
                    amountPaise: 50000,
                    status: "requested",
                  },
                ];
              }
              if (table === payoutRequests) {
                return [];
              }
              return [];
            },
          }),
        }),
      } as unknown as Database;

      const summary = await calculateFinanceSummary(ledgerDb, order.eventId);
      expect(summary.availableToWithdrawPaise).toBe(0);
    });
  });
});
