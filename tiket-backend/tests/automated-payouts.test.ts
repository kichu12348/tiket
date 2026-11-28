import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { createHmac, randomUUID } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import db from "../src/db";
import {
  events,
  orderItems,
  orders,
  payoutRequests,
  refunds,
} from "../src/db/schema";
import {
  gateway,
  platformGateway,
  setTestGateway,
  setTestSdk,
  RazorpayGatewayAdapter,
  type PaymentGateway,
} from "../src/services/gateway.service";
import { initializeGatewayOrder } from "../src/services/checkout.service";
import {
  calculateFinanceSummary,
  requestPayout,
  updateBankAccount,
} from "../src/controllers/commerce.controller";
import type { Database } from "../src/db/types";

describe("Custodial Ledger, Manual Withdrawals & Standard Razorpay Orders", () => {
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

  describe("1. Standard Paid Order Creation (No Route Transfers, No Bank Required)", () => {
    test("initializeGatewayOrder creates a standard Razorpay order without transfers even when bankAccount is null", async () => {
      let capturedCreateArgs = null as {
        amount: number;
        receipt: string;
      } | null;
      const updatedPayloads: Record<string, unknown>[] = [];

      const standardGateway: PaymentGateway = {
        providerName: "razorpay",
        getClientConfig: (order) => ({
          provider: "razorpay",
          orderId: order.paymentIntentId,
          amount: order.totalPaise,
          currency: order.currency,
        }),
        verifyClientCallback: () => true,
        verifyAndParseWebhook: () => ({
          eventId: "evt_1",
          normalizedEvent: { kind: "ignored" },
        }),
        async createOrder(amount, receipt) {
          capturedCreateArgs = { amount, receipt };
          return {
            id: "order_std_123",
            amount,
            currency: "INR",
            receipt,
          };
        },
        async findOrder() {
          return undefined;
        },
        async fetchPayment() {
          return {
            id: "pay_1",
            order_id: "order_std_123",
            amount: 50000,
            currency: "INR",
            status: "captured",
            amount_refunded: 0,
          };
        },
        async orderPayments() {
          return [];
        },
        async createRefund(paymentId, amount, commandId) {
          return {
            id: "rfnd_1",
            payment_id: paymentId,
            amount,
            status: "processed",
            notes: { commandId },
          };
        },
        async refunds() {
          return [];
        },
      };

      setTestGateway(standardGateway);

      let updateCall = 0;
      const updateSpy = spyOn(db, "update").mockImplementation((() => ({
        set: (vals: Record<string, unknown>) => {
          updatedPayloads.push(vals);
          return {
            where: () => {
              updateCall++;
              if (updateCall === 1) {
                return {
                  returning: () =>
                    Promise.resolve([
                      {
                        id: "ord_no_bank_1",
                        eventId: "evt_no_bank_1",
                        totalPaise: 50000,
                        currency: "INR",
                        initializationState: "creating",
                      },
                    ]),
                };
              }
              return Promise.resolve([]);
            },
          };
        },
      })) as unknown as typeof db.update);

      try {
        await initializeGatewayOrder("ord_no_bank_1");

        expect(capturedCreateArgs).toEqual({
          amount: 50000,
          receipt: "ord_no_bank_1",
        });
        expect(updatedPayloads).toHaveLength(2);
        expect(updatedPayloads[1]).toMatchObject({
          paymentIntentId: "order_std_123",
          initializationState: "ready",
        });
      } finally {
        updateSpy.mockRestore();
      }
    });

    test("RazorpayGatewayAdapter.createOrder never sends transfers in the Orders API payload", async () => {
      let capturedOptions = null as Record<string, unknown> | null;
      setTestSdk({
        orders: {
          create: async (options: Record<string, unknown>) => {
            capturedOptions = options;
            return {
              id: `order_${randomUUID()}`,
              amount: options.amount,
              currency: options.currency,
              receipt: options.receipt,
            };
          },
        },
      });

      const order = await gateway().createOrder(75000, "ord_rcpt_std_1");
      expect(order.amount).toBe(75000);
      expect(order.receipt).toBe("ord_rcpt_std_1");
      expect(capturedOptions).toEqual({
        amount: 75000,
        currency: "INR",
        receipt: "ord_rcpt_std_1",
        notes: { orderId: "ord_rcpt_std_1" },
      });
      expect(
        (capturedOptions as Record<string, unknown> | null)?.transfers,
      ).toBeUndefined();
    });
  });

  describe("2. Direct Bank Account Persistence (`updateBankAccount`)", () => {
    test("persists bank details directly to events.bankAccount without calling Razorpay", async () => {
      let updatedSet: Record<string, unknown> | null = null;
      let sdkCalled = false;

      setTestSdk({
        accounts: {
          create: async () => {
            sdkCalled = true;
            return { id: "acc_should_not_happen" };
          },
        },
      });

      const selectSpy = spyOn(db, "select").mockImplementation((() => ({
        from: () => ({
          where: () =>
            Promise.resolve([
              {
                id: "evt_bank_1",
                organizationId: "owner_1",
                bankAccount: null,
              },
            ]),
        }),
      })) as unknown as typeof db.select);

      const updateSpy = spyOn(db, "update").mockImplementation((() => ({
        set: (vals: Record<string, unknown>) => {
          updatedSet = vals;
          return {
            where: () => Promise.resolve([]),
          };
        },
      })) as unknown as typeof db.update);

      try {
        const req = {
          params: { eventId: "evt_bank_1" },
          user: { id: "owner_1" },
          jwtVerify: async () => ({ id: "owner_1" }),
          body: {
            accountHolderName: "Jane Doe Events",
            phone: "9876543210",
            accountNumber: "123456789012",
            ifscCode: "hdfc0001234",
            bankName: "HDFC Bank",
            accountType: "saving" as const,
            upiId: "janedoe@okaxis",
          },
        } as unknown as FastifyRequest<{
          Params: { eventId: string };
          Body: {
            accountHolderName: string;
            phone: string;
            accountNumber: string;
            ifscCode: string;
            bankName: string;
            accountType?: "current" | "saving";
            upiId?: string | null;
          };
        }>;

        const res = await updateBankAccount(req);

        expect(sdkCalled).toBe(false);
        expect(res.success).toBe(true);
        expect(res.bankAccount).toMatchObject({
          accountHolderName: "Jane Doe Events",
          phone: "9876543210",
          accountNumber: "123456789012",
          ifscCode: "HDFC0001234",
          bankName: "HDFC Bank",
          accountType: "saving",
          upiId: "janedoe@okaxis",
        });
        expect(res.bankAccount.updatedAt).toBeDefined();
        expect(
          (res.bankAccount as unknown as Record<string, unknown>)
            .gatewayAccountId,
        ).toBeUndefined();
        expect(updatedSet).not.toBeNull();
      } finally {
        selectSpy.mockRestore();
        updateSpy.mockRestore();
      }
    });
  });

  describe("3. Manual Withdrawal Requests (`requestPayout`)", () => {
    function buildPayoutTxMock(options: {
      eventRow: {
        id: string;
        organizationId: string;
        bankAccount: {
          accountHolderName: string;
          phone: string;
          accountNumber: string;
          ifscCode: string;
          bankName: string;
          accountType?: "current" | "saving";
          upiId?: string | null;
        } | null;
      };
      netEarningsPaise: number;
      existingPayouts: {
        eventId: string;
        amountPaise: number;
        status: string;
      }[];
    }) {
      const insertedRows: Record<string, unknown>[] = [];
      const mockTx = {
        select: () => ({
          from: (table: unknown) => ({
            where: () => {
              if (table === events) {
                return {
                  for: () => Promise.resolve([options.eventRow]),
                };
              }
              if (table === orders) {
                return Promise.resolve([
                  {
                    id: "ord_1",
                    eventId: options.eventRow.id,
                    paymentStatus: "success",
                    totalPaise: options.netEarningsPaise,
                  },
                ]);
              }
              if (table === orderItems) {
                return Promise.resolve([
                  {
                    orderId: "ord_1",
                    unitPricePaise: options.netEarningsPaise,
                    discountPaise: 0,
                    platformFeePaise: 0,
                    ticketTaxPaise: 0,
                    feeTaxPaise: 0,
                    organizerNetPaise: options.netEarningsPaise,
                  },
                ]);
              }
              if (table === refunds) {
                return Promise.resolve([]);
              }
              if (table === payoutRequests) {
                return Promise.resolve(
                  options.existingPayouts.filter((p) =>
                    ["requested", "processing", "paid"].includes(p.status),
                  ),
                );
              }
              return Promise.resolve([]);
            },
          }),
        }),
        insert: (table: unknown) => ({
          values: (vals: Record<string, unknown>) => {
            if (table === payoutRequests) {
              const row = {
                id: "payout_req_1",
                createdAt: new Date(),
                updatedAt: new Date(),
                ...vals,
              };
              insertedRows.push(row);
              return {
                returning: () => Promise.resolve([row]),
              };
            }
            return {
              returning: () => Promise.resolve([vals]),
            };
          },
        }),
      };
      return { mockTx, insertedRows };
    }

    test("creates a 'requested' payout_requests row and deducts from availableToWithdrawPaise", async () => {
      const existingPayouts: {
        eventId: string;
        amountPaise: number;
        status: string;
      }[] = [];

      const { mockTx, insertedRows } = buildPayoutTxMock({
        eventRow: {
          id: "evt_payout_1",
          organizationId: "owner_1",
          bankAccount: {
            accountHolderName: "Organizer LLC",
            phone: "9876543210",
            accountNumber: "987654321098",
            ifscCode: "ICIC0000001",
            bankName: "ICICI Bank",
          },
        },
        netEarningsPaise: 100000,
        existingPayouts,
      });

      const txSpy = spyOn(db, "transaction").mockImplementation((async (
        fn: (tx: unknown) => Promise<unknown>,
      ) => fn(mockTx)) as unknown as typeof db.transaction);

      let statusCode = 0;
      let sentBody: unknown = null;
      const reply = {
        code: (c: number) => {
          statusCode = c;
          return reply;
        },
        send: (b: unknown) => {
          sentBody = b;
          return b;
        },
      } as unknown as FastifyReply;

      try {
        const req = {
          params: { eventId: "evt_payout_1" },
          user: { id: "owner_1" },
          jwtVerify: async () => ({ id: "owner_1" }),
          body: { amountPaise: 60000, notes: "First batch" },
        } as unknown as FastifyRequest<{
          Params: { eventId: string };
          Body: { amountPaise: number; notes?: string | null };
        }>;

        await requestPayout(req, reply);

        expect(statusCode).toBe(201);
        expect(insertedRows).toHaveLength(1);
        expect(sentBody).toMatchObject({
          id: "payout_req_1",
          eventId: "evt_payout_1",
          requestedBy: "owner_1",
          amountPaise: 60000,
          status: "requested",
          notes: "First batch",
          bankSnapshot: {
            accountHolderName: "Organizer LLC",
            maskedAccountNumber: "••••••••1098",
            ifscCode: "ICIC0000001",
            bankName: "ICICI Bank",
            upiId: null,
          },
        });

        existingPayouts.push({
          eventId: "evt_payout_1",
          amountPaise: 60000,
          status: "requested",
        });

        const summaryAfter = await calculateFinanceSummary(
          mockTx as unknown as Database,
          "evt_payout_1",
        );
        expect(summaryAfter.withdrawnOrPendingPaise).toBe(60000);
        expect(summaryAfter.availableToWithdrawPaise).toBe(40000);
      } finally {
        txSpy.mockRestore();
      }
    });

    test("rejects over-withdrawal and missing bank account with 400", async () => {
      const { mockTx } = buildPayoutTxMock({
        eventRow: {
          id: "evt_payout_2",
          organizationId: "owner_1",
          bankAccount: {
            accountHolderName: "Organizer LLC",
            phone: "9876543210",
            accountNumber: "987654321098",
            ifscCode: "ICIC0000001",
            bankName: "ICICI Bank",
          },
        },
        netEarningsPaise: 50000,
        existingPayouts: [
          { eventId: "evt_payout_2", amountPaise: 30000, status: "paid" },
        ],
      });

      const txSpy = spyOn(db, "transaction").mockImplementation((async (
        fn: (tx: unknown) => Promise<unknown>,
      ) => fn(mockTx)) as unknown as typeof db.transaction);

      const reply = {
        code: () => reply,
        send: (b: unknown) => b,
      } as unknown as FastifyReply;

      try {
        const reqOver = {
          params: { eventId: "evt_payout_2" },
          user: { id: "owner_1" },
          jwtVerify: async () => ({ id: "owner_1" }),
          body: { amountPaise: 20001 },
        } as unknown as FastifyRequest<{
          Params: { eventId: string };
          Body: { amountPaise: number; notes?: string | null };
        }>;

        await expect(requestPayout(reqOver, reply)).rejects.toMatchObject({
          statusCode: 400,
        });

        const { mockTx: noBankTx } = buildPayoutTxMock({
          eventRow: {
            id: "evt_payout_3",
            organizationId: "owner_1",
            bankAccount: null,
          },
          netEarningsPaise: 50000,
          existingPayouts: [],
        });
        txSpy.mockImplementation((async (
          fn: (tx: unknown) => Promise<unknown>,
        ) => fn(noBankTx)) as unknown as typeof db.transaction);

        const reqNoBank = {
          params: { eventId: "evt_payout_3" },
          user: { id: "owner_1" },
          jwtVerify: async () => ({ id: "owner_1" }),
          body: { amountPaise: 10000 },
        } as unknown as FastifyRequest<{
          Params: { eventId: string };
          Body: { amountPaise: number; notes?: string | null };
        }>;

        await expect(requestPayout(reqNoBank, reply)).rejects.toMatchObject({
          statusCode: 400,
        });
      } finally {
        txSpy.mockRestore();
      }
    });
  });

  describe("4. Webhook Signature & Standard Event Parsing (`verifyAndParseWebhook`)", () => {
    const adapter = new RazorpayGatewayAdapter();

    function sign(body: Buffer): string {
      return createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET!)
        .update(body)
        .digest("hex");
    }

    test("rejects a 1-byte tampered payload and ignores x-skip-signature-verify header", () => {
      const payload = Buffer.from(
        JSON.stringify({
          event: "payment.captured",
          payload: {
            payment: {
              entity: {
                id: "pay_sig_1",
                order_id: "order_sig_1",
                amount: 50000,
                currency: "INR",
                status: "captured",
              },
            },
          },
        }),
      );
      const validSig = sign(payload);
      const tampered = Buffer.from(payload);
      const lastIdx = tampered.length - 2;
      tampered[lastIdx] = tampered[lastIdx] === 0x20 ? 0x0a : 0x20;

      expect(() =>
        adapter.verifyAndParseWebhook(tampered, {
          "x-razorpay-signature": validSig,
          "x-razorpay-event-id": "evt_tamper_1",
        }),
      ).toThrow("Invalid webhook signature.");

      expect(() =>
        adapter.verifyAndParseWebhook(payload, {
          "x-skip-signature-verify": "true",
          "x-razorpay-event-id": "evt_bypass_attempt",
        }),
      ).toThrow("Missing webhook headers.");
    });

    test("processes payment.captured, order.paid, and refund.processed while ignoring legacy Route/payout events", () => {
      const capturedBuf = Buffer.from(
        JSON.stringify({
          event: "payment.captured",
          payload: {
            payment: {
              entity: {
                id: "pay_cap_1",
                order_id: "order_cap_1",
                amount: 40000,
                currency: "INR",
                status: "captured",
              },
            },
          },
        }),
      );
      const capturedParsed = adapter.verifyAndParseWebhook(capturedBuf, {
        "x-razorpay-signature": sign(capturedBuf),
        "x-razorpay-event-id": "evt_cap_1",
      });
      expect(capturedParsed.normalizedEvent).toEqual({
        kind: "payment",
        payment: {
          id: "pay_cap_1",
          order_id: "order_cap_1",
          amount: 40000,
          currency: "INR",
          status: "captured",
          amount_refunded: 0,
        },
      });

      const orderPaidBuf = Buffer.from(
        JSON.stringify({
          event: "order.paid",
          payload: {
            payment: {
              entity: {
                id: "pay_op_1",
                order_id: "order_op_1",
                amount: 60000,
                currency: "INR",
                status: "captured",
              },
            },
          },
        }),
      );
      const orderPaidParsed = adapter.verifyAndParseWebhook(orderPaidBuf, {
        "x-razorpay-signature": sign(orderPaidBuf),
        "x-razorpay-event-id": "evt_op_1",
      });
      expect(orderPaidParsed.normalizedEvent.kind).toBe("payment");

      const refundBuf = Buffer.from(
        JSON.stringify({
          event: "refund.processed",
          payload: {
            refund: {
              entity: {
                id: "rfnd_proc_1",
                payment_id: "pay_cap_1",
                amount: 40000,
                status: "processed",
                notes: { commandId: "cmd_1" },
              },
            },
          },
        }),
      );
      const refundParsed = adapter.verifyAndParseWebhook(refundBuf, {
        "x-razorpay-signature": sign(refundBuf),
        "x-razorpay-event-id": "evt_rfnd_1",
      });
      expect(refundParsed.normalizedEvent).toEqual({
        kind: "refund",
        refund: {
          id: "rfnd_proc_1",
          payment_id: "pay_cap_1",
          amount: 40000,
          status: "processed",
          notes: { commandId: "cmd_1" },
        },
      });

      for (const ignoredEvent of [
        "payout.processed",
        "transfer.settled",
        "settlement.processed",
      ]) {
        const buf = Buffer.from(JSON.stringify({ event: ignoredEvent }));
        const parsed = adapter.verifyAndParseWebhook(buf, {
          "x-razorpay-signature": sign(buf),
          "x-razorpay-event-id": `evt_${ignoredEvent.replaceAll(".", "_")}`,
        });
        expect(parsed.normalizedEvent).toEqual({ kind: "ignored" });
      }
    });
  });
});
