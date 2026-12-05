import { useMemo } from "react";
import { useEventFees } from "@/hooks/useEventFees";
import { computeFeePreview, type FeePreview } from "@/lib/fees";
import type { EventFees } from "@/types/event";

export interface TicketFeePreviewState {
  fees: EventFees | null;
  /** Null until the server fee rates have loaded. */
  preview: FeePreview | null;
  /** Platform + gateway fee the buyer pays when fees are included, whatever the switch says. */
  includedProcessingFeePaise: number | null;
}

/** Live fee preview for a ticket priced in rupees, using the server-owned rates. */
export function useTicketFeePreview(
  priceRupees: number,
  passFeeToCustomer: boolean,
): TicketFeePreviewState {
  const fees = useEventFees();
  return useMemo(() => {
    if (!fees) {
      return { fees, preview: null, includedProcessingFeePaise: null };
    }
    const pricePaise = Math.round(priceRupees * 100);
    const preview = computeFeePreview(pricePaise, fees, passFeeToCustomer);
    const included = passFeeToCustomer
      ? preview
      : computeFeePreview(pricePaise, fees, true);
    return {
      fees,
      preview,
      includedProcessingFeePaise: included.processingFeePaise,
    };
  }, [fees, priceRupees, passFeeToCustomer]);
}