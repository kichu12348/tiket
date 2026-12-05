import { describe, expect, test } from "bun:test";
import { computeFeePreview } from "@/lib/fees";

const fees = { platformFeePercent: 4, gatewayFeePercent: 2.7 };

describe("computeFeePreview", () => {
  test("fees passed to buyer: buyer pays both fees and the organizer keeps the full price", () => {
    expect(computeFeePreview(10000, fees, true)).toEqual({
      platformFeePaise: 400,
      gatewayFeePaise: 289,
      processingFeePaise: 689,
      customerPaysPaise: 10689,
      organizerReceivesPaise: 10000,
    });
  });

  test("fees absorbed by host: buyer pays the price, both fees come out of the organizer's share", () => {
    expect(computeFeePreview(10000, fees, false)).toEqual({
      platformFeePaise: 400,
      gatewayFeePaise: 270,
      processingFeePaise: 670,
      customerPaysPaise: 10000,
      organizerReceivesPaise: 9330,
    });
  });

  test("the gateway fee covers the provider's cut of what the buyer pays", () => {
    for (const price of [100, 999, 10000, 49900, 123457]) {
      const p = computeFeePreview(price, fees, true);
      const providerTake = Math.round((p.customerPaysPaise * 270) / 10000);
      expect(Math.abs(providerTake - p.gatewayFeePaise)).toBeLessThanOrEqual(1);
    }
  });

  test("a free ticket has no fees", () => {
    const free = {
      platformFeePaise: 0,
      gatewayFeePaise: 0,
      processingFeePaise: 0,
      customerPaysPaise: 0,
      organizerReceivesPaise: 0,
    };
    expect(computeFeePreview(0, fees, true)).toEqual(free);
    expect(computeFeePreview(0, fees, false)).toEqual(free);
  });

  test("zero rates charge nothing extra", () => {
    const zero = { platformFeePercent: 0, gatewayFeePercent: 0 };
    expect(computeFeePreview(49900, zero, true).customerPaysPaise).toBe(49900);
    expect(computeFeePreview(49900, zero, false).organizerReceivesPaise).toBe(
      49900,
    );
  });
});