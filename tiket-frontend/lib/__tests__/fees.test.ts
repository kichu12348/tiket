import { describe, expect, test } from "bun:test";
import { computeFeePreview } from "@/lib/fees";

const fees = { platformFeePercent: 4, gatewayFeePercent: 2.7 };

describe("computeFeePreview", () => {
  test("fee passed to buyer: gateway fee comes out of the organizer's price", () => {
    expect(computeFeePreview(10000, fees, true)).toEqual({
      platformFeePaise: 400,
      gatewayFeePaise: 281,
      customerPaysPaise: 10400,
      organizerReceivesPaise: 9719,
    });
  });

  test("fee absorbed by host: both fees come out of the organizer's price", () => {
    expect(computeFeePreview(10000, fees, false)).toEqual({
      platformFeePaise: 400,
      gatewayFeePaise: 270,
      customerPaysPaise: 10000,
      organizerReceivesPaise: 9330,
    });
  });

  test("a free ticket has no fees", () => {
    expect(computeFeePreview(0, fees, true)).toEqual({
      platformFeePaise: 0,
      gatewayFeePaise: 0,
      customerPaysPaise: 0,
      organizerReceivesPaise: 0,
    });
  });

  test("zero rates leave the organizer with the full price", () => {
    const zero = { platformFeePercent: 0, gatewayFeePercent: 0 };
    expect(computeFeePreview(49900, zero, true).organizerReceivesPaise).toBe(
      49900,
    );
    expect(computeFeePreview(49900, zero, false).organizerReceivesPaise).toBe(
      49900,
    );
  });

  test("fractional percents round like the server's whole-basis-point math", () => {
    // 2.36% (2% + 18% GST) of 100000 paise.
    const gst = { platformFeePercent: 0, gatewayFeePercent: 2.36 };
    expect(computeFeePreview(100000, gst, false).gatewayFeePaise).toBe(2360);
  });
});