import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import api from "@/lib/api";
import {
  checkoutTimeoutSeconds,
  openRazorpay,
  type OrderWithGateway,
  type RazorpayCheckoutOptions,
  type RazorpayInstance,
} from "@/lib/razorpay";

const NOW = Date.parse("2026-01-05T10:00:00.000Z");
const inSeconds = (seconds: number) =>
  new Date(NOW + seconds * 1000).toISOString();

describe("checkoutTimeoutSeconds", () => {
  test("is the time left on the hold minus a 30 second margin", () => {
    expect(checkoutTimeoutSeconds(inSeconds(600), NOW)).toBe(570);
  });

  test("never drops below one minute, even for a hold that is nearly over", () => {
    expect(checkoutTimeoutSeconds(inSeconds(40), NOW)).toBe(60);
    expect(checkoutTimeoutSeconds(inSeconds(-120), NOW)).toBe(60);
  });

  test("returns undefined when there is no usable expiry", () => {
    expect(checkoutTimeoutSeconds(null, NOW)).toBeUndefined();
    expect(checkoutTimeoutSeconds(undefined, NOW)).toBeUndefined();
    expect(checkoutTimeoutSeconds("not a date", NOW)).toBeUndefined();
  });
});

describe("openRazorpay timeout", () => {
  // Dismissing the checkout cancels the order; keep that off the network.
  let postSpy: ReturnType<typeof spyOn>;
  beforeEach(() => {
    postSpy = spyOn(api, "post").mockResolvedValue({ data: { success: true } });
  });
  afterEach(() => {
    postSpy.mockRestore();
  });

  function orderExpiring(expiresAt: string | null): OrderWithGateway {
    return {
      order: {
        id: "order-1",
        eventId: "event-1",
        status: "pending",
        totalAmount: "100.00",
        expiresAt,
      },
      razorpayOrder: {
        id: "order_gw_1",
        amount: 10000,
        currency: "INR",
        keyId: "rzp_test_key",
      },
    } as OrderWithGateway;
  }

  function captureOptions() {
    const captured: { options?: RazorpayCheckoutOptions } = {};
    class FakeRazorpay implements RazorpayInstance {
      constructor(options: RazorpayCheckoutOptions) {
        captured.options = options;
      }
      on() {}
      open() {
        void captured.options?.modal.ondismiss();
      }
    }
    return { captured, FakeRazorpay };
  }

  test("passes the remaining hold time to Razorpay", async () => {
    const { captured, FakeRazorpay } = captureOptions();
    const expiresAt = new Date(Date.now() + 12 * 60_000).toISOString();
    await openRazorpay(
      orderExpiring(expiresAt),
      { name: "Ada", email: "ada@example.com" },
      FakeRazorpay,
    );
    const timeout = captured.options?.timeout;
    expect(typeof timeout).toBe("number");
    expect(timeout).toBeLessThanOrEqual(12 * 60 - 30);
    expect(timeout).toBeGreaterThan(12 * 60 - 40);
  });

  test("omits the timeout when the order has no expiry", async () => {
    const { captured, FakeRazorpay } = captureOptions();
    await openRazorpay(
      orderExpiring(null),
      { name: "Ada", email: "ada@example.com" },
      FakeRazorpay,
    );
    expect(captured.options).toBeDefined();
    expect("timeout" in (captured.options ?? {})).toBe(false);
  });
});
