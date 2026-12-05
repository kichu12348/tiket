import { HttpError } from "../utils/errors";

export interface PricingPolicy {
  version: string;
  ticketTaxBps: number;
  platformFeeBps: number;
  platformFeePaise: number;
  feeTaxBps: number;
  /** Payment gateway rate in bps, saved on the order. Absent means no gateway fee. */
  gatewayFeeBps?: number;
}
export interface Discount {
  kind: "percent" | "fixed" | "access";
  value: number;
  ticketTypeIds: string[];
}
export function pricingPolicy(
  eventPlatformFeeBps?: number,
  eventGatewayFeeBps?: number,
): PricingPolicy {
  const integer = (key: string, max: number) => {
    const value = Number(process.env[key] || 0);
    if (!Number.isInteger(value) || value < 0 || value > max)
      throw new Error(`Invalid ${key}`);
    return value;
  };
  const envFeeBps = integer("PLATFORM_FEE_BPS", 10000);
  const platformFeeBps =
    eventPlatformFeeBps !== undefined ? eventPlatformFeeBps : envFeeBps;

  return {
    version: process.env.PRICING_POLICY_VERSION || "zero-v1",
    ticketTaxBps: integer("TICKET_TAX_BPS", 10000),
    platformFeeBps,
    platformFeePaise: integer("PLATFORM_FEE_PAISE", 100000),
    feeTaxBps: integer("FEE_TAX_BPS", 10000),
    ...(eventGatewayFeeBps !== undefined && {
      gatewayFeeBps: eventGatewayFeeBps,
    }),
  };
}
/** Gateway fee the buyer adds on top so the provider's cut of the total leaves `payablePaise` intact. */
function gatewayFeeOnPayable(payablePaise: number, bps: number): number {
  if (!bps || payablePaise <= 0) return 0;
  return Math.round((payablePaise * bps) / (10000 - bps));
}
/** Gateway fee the provider takes from an amount it captures. */
function gatewayFeeOnCaptured(capturedPaise: number, bps: number): number {
  if (!bps || capturedPaise <= 0) return 0;
  return Math.round((capturedPaise * bps) / 10000);
}
export function priceCart(
  items: {
    ticketTypeId: string;
    unitPricePaise: number;
    passFeeToCustomer?: boolean;
  }[],
  policy: PricingPolicy,
  coupon?: Discount,
) {
  const eligible = items.map(
    (item) =>
      !coupon?.ticketTypeIds.length ||
      coupon.ticketTypeIds.includes(item.ticketTypeId),
  );
  const base = items.reduce(
    (sum, item, i) => sum + (eligible[i] ? item.unitPricePaise : 0),
    0,
  );
  let remaining =
    coupon?.kind === "percent"
      ? Math.floor((base * coupon.value) / 10000)
      : coupon?.kind === "fixed"
        ? Math.min(base, coupon.value)
        : 0;
  if (remaining < 0 || remaining > base)
    throw new HttpError(400, "Invalid discount.");
  const discounts = items.map((item, i) =>
    eligible[i] && base
      ? Number((BigInt(remaining) * BigInt(item.unitPricePaise)) / BigInt(base))
      : 0,
  );
  remaining -= discounts.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length && remaining; i++)
    if (eligible[i] && items[i]!.unitPricePaise > discounts[i]!) {
      discounts[i]!++;
      remaining--;
    }
  const gatewayBps = policy.gatewayFeeBps ?? 0;
  if (!Number.isInteger(gatewayBps) || gatewayBps < 0 || gatewayBps >= 10000)
    throw new Error("Invalid gateway fee rate.");
  const lines = items.map((item, i) => {
    const discountPaise = discounts[i]!;
    const passFeeToCustomer = item.passFeeToCustomer ?? true;
    const net = item.unitPricePaise - discountPaise;
    const ticketTaxPaise = Math.round((net * policy.ticketTaxBps) / 10000);
    const rawPlatformFee =
      net > 0
        ? Math.round((net * policy.platformFeeBps) / 10000) +
          policy.platformFeePaise
        : 0;
    const platformFeePaise = passFeeToCustomer
      ? rawPlatformFee
      : Math.min(net, rawPlatformFee);
    const feeTaxPaise = Math.round(
      (platformFeePaise * policy.feeTaxBps) / 10000,
    );
    // The provider charges its rate on the whole amount captured. When the buyer
    // pays it, gross up so the organizer still nets the full price after the
    // provider's cut: gateway = payable * bps / (10000 - bps).
    const payableBeforeGateway =
      net + ticketTaxPaise + platformFeePaise + feeTaxPaise;
    const gatewayFeePaise = passFeeToCustomer
      ? gatewayFeeOnPayable(payableBeforeGateway, gatewayBps)
      : gatewayFeeOnCaptured(net + ticketTaxPaise, gatewayBps);
    const totalPaise = passFeeToCustomer
      ? payableBeforeGateway + gatewayFeePaise
      : net + ticketTaxPaise;
    const organizerNetPaise = passFeeToCustomer
      ? net
      : Math.max(0, net - platformFeePaise - feeTaxPaise - gatewayFeePaise);

    return {
      ...item,
      passFeeToCustomer,
      discountPaise,
      ticketTaxPaise,
      platformFeePaise,
      feeTaxPaise,
      gatewayFeePaise,
      totalPaise,
      organizerNetPaise,
    };
  });
  const totalPaise = lines.reduce((sum, line) => sum + line.totalPaise, 0);
  if (!Number.isSafeInteger(totalPaise) || totalPaise > 2_000_000_000)
    throw new HttpError(400, "Order amount exceeds the supported limit.");
  const customerFeePaise = lines
    .filter((l) => l.passFeeToCustomer)
    .reduce(
      (sum, l) => sum + l.platformFeePaise + l.feeTaxPaise + l.gatewayFeePaise,
      0,
    );
  const absorbedFeePaise = lines
    .filter((l) => !l.passFeeToCustomer)
    .reduce(
      (sum, l) => sum + l.platformFeePaise + l.feeTaxPaise + l.gatewayFeePaise,
      0,
    );
  return { lines, totalPaise, customerFeePaise, absorbedFeePaise };
}
