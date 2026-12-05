import type { EventFees } from "@/types/event";

export interface FeePreview {
  platformFeePaise: number;
  gatewayFeePaise: number;
  customerPaysPaise: number;
  organizerReceivesPaise: number;
}

/** Percent (e.g. 2.7) to whole basis points (270), so rounding matches the server. */
const toBps = (percent: number) => Math.round(percent * 100);

/**
 * Preview of what a buyer pays and what the organizer keeps for one ticket.
 * Mirrors the server: the platform fee is charged on the ticket price, the
 * gateway fee on what the buyer pays.
 */
export function computeFeePreview(
  pricePaise: number,
  fees: EventFees,
  passFeeToCustomer: boolean,
): FeePreview {
  const platformFeePaise =
    pricePaise > 0
      ? Math.round((pricePaise * toBps(fees.platformFeePercent)) / 10000)
      : 0;
  const customerPaysPaise = passFeeToCustomer
    ? pricePaise + platformFeePaise
    : pricePaise;
  const gatewayFeePaise = Math.round(
    (customerPaysPaise * toBps(fees.gatewayFeePercent)) / 10000,
  );
  return {
    platformFeePaise,
    gatewayFeePaise,
    customerPaysPaise,
    organizerReceivesPaise:
      customerPaysPaise - platformFeePaise - gatewayFeePaise,
  };
}
