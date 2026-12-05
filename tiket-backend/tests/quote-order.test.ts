import { afterEach, describe, expect, spyOn, test } from "bun:test";
import type { FastifyRequest } from "fastify";
import { quoteOrder } from "../src/controllers/order.controller";
import * as checkoutService from "../src/services/checkout.service";
import type { CheckoutBody } from "../src/services/checkout.service";

describe("quoteOrder controller optional auth", () => {
  let quoteSpy: ReturnType<typeof spyOn<typeof checkoutService, "quoteCheckout">> | null =
    null;

  afterEach(() => {
    quoteSpy?.mockRestore();
    quoteSpy = null;
  });

  const sampleBody: CheckoutBody = {
    eventId: "11111111-1111-4111-8111-111111111111",
    ticketTypeId: "22222222-2222-4222-8222-222222222222",
    code: "EARLY10",
  };

  const mockQuoteResult = {
    totalPaise: 9000,
    currency: "INR",
    lines: [
      {
        ticketTypeId: "22222222-2222-4222-8222-222222222222",
        unitPricePaise: 10000,
        passFeeToCustomer: true,
        discountPaise: 1000,
        ticketTaxPaise: 0,
        platformFeePaise: 0,
        feeTaxPaise: 0,
        gatewayFeePaise: 0,
        totalPaise: 9000,
        organizerNetPaise: 9000,
      },
    ],
    policy: {
      version: "zero-v1",
      ticketTaxBps: 0,
      platformFeeBps: 0,
      platformFeePaise: 0,
      feeTaxBps: 0,
    },
    coupon: {
      code: "EARLY10",
      kind: "percent" as const,
      value: 1000,
      ticketTypeIds: [],
    },
  };

  test("passes userId = null when authorization header is absent", async () => {
    quoteSpy = spyOn(checkoutService, "quoteCheckout").mockResolvedValue(
      mockQuoteResult,
    );

    let jwtCalled = false;
    const req = {
      headers: {},
      body: sampleBody,
      jwtVerify: async () => {
        jwtCalled = true;
      },
    } as unknown as FastifyRequest<{ Body: CheckoutBody }>;

    const result = await quoteOrder(req);

    expect(jwtCalled).toBe(false);
    expect(quoteSpy).toHaveBeenCalledWith(sampleBody, null);
    expect(result).toEqual(mockQuoteResult);
  });

  test("passes userId when authorization header has valid JWT", async () => {
    quoteSpy = spyOn(checkoutService, "quoteCheckout").mockResolvedValue(
      mockQuoteResult,
    );

    const req = {
      headers: { authorization: "Bearer valid-token" },
      body: sampleBody,
      user: { id: "user-123" },
      jwtVerify: async () => ({ id: "user-123" }),
    } as unknown as FastifyRequest<{ Body: CheckoutBody }>;

    const result = await quoteOrder(req);

    expect(quoteSpy).toHaveBeenCalledWith(sampleBody, "user-123");
    expect(result.totalPaise).toBe(9000);
  });

  test("falls back to userId = null when authorization header fails jwtVerify", async () => {
    quoteSpy = spyOn(checkoutService, "quoteCheckout").mockResolvedValue(
      mockQuoteResult,
    );

    const req = {
      headers: { authorization: "Bearer expired-token" },
      body: sampleBody,
      jwtVerify: async () => {
        throw new Error("jwt expired");
      },
    } as unknown as FastifyRequest<{ Body: CheckoutBody }>;

    await quoteOrder(req);

    expect(quoteSpy).toHaveBeenCalledWith(sampleBody, null);
  });
});
