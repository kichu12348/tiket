import type { EventFees } from "@/types/event";

export interface FeePreview {
  platformFeePaise: number;
  gatewayFeePaise: number;
  /** Platform + gateway fee. */
  processingFeePaise: number;
  customerPaysPaise: number;
  organizerReceivesPaise: number;
}

/** Percent (e.g. 2.7) to whole basis points (270), so rounding matches the server. */
const toBps = (percent: number) => Math.round(percent * 100);

/**
 * Preview of what a buyer pays and what the organizer keeps for one ticket.
 * Mirrors the server's pricing:
 * - fees passed to the buyer: the buyer pays price + platform fee + a gateway
 *   fee grossed up so the provider's cut of the total is covered, and the
 *   organizer keeps the full price;
 * - fees absorbed by the host: the buyer pays the price, and both fees come
 *   out of the organizer's share.
 */
export function computeFeePreview(
  pricePaise: number,
  fees: EventFees,
  passFeeToCustomer: boolean,
): FeePreview {
  const platformBps = toBps(fees.platformFeePercent);
  const gatewayBps = toBps(fees.gatewayFeePercent);
  const platformFeePaise =
    pricePaise > 0 ? Math.round((pricePaise * platformBps) / 10000) : 0;

  if (passFeeToCustomer) {
    const payableBeforeGateway = pricePaise + platformFeePaise;
    const gatewayFeePaise =
      payableBeforeGateway > 0 && gatewayBps > 0
        ? Math.round((payableBeforeGateway * gatewayBps) / (10000 - gatewayBps))
        : 0;
    return {
      platformFeePaise,
      gatewayFeePaise,
      processingFeePaise: platformFeePaise + gatewayFeePaise,
      customerPaysPaise: payableBeforeGateway + gatewayFeePaise,
      organizerReceivesPaise: pricePaise,
    };
  }

  const gatewayFeePaise =
    pricePaise > 0 ? Math.round((pricePaise * gatewayBps) / 10000) : 0;
  return {
    platformFeePaise,
    gatewayFeePaise,
    processingFeePaise: platformFeePaise + gatewayFeePaise,
    customerPaysPaise: pricePaise,
    organizerReceivesPaise: Math.max(
      0,
      pricePaise - platformFeePaise - gatewayFeePaise,
    ),
  };
}
