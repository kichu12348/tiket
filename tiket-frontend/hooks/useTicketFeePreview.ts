import { useMemo } from "react";
import { useEventFees } from "@/hooks/useEventFees";
import { computeFeePreview, type FeePreview } from "@/lib/fees";
import type { EventFees } from "@/types/event";

export interface TicketFeePreviewState {
  fees: EventFees | null;
  /** Null until the server fee rates have loaded. */
  preview: FeePreview | null;
}

/** Live fee preview for a ticket priced in rupees, using the server-owned rates. */
export function useTicketFeePreview(
  priceRupees: number,
  passFeeToCustomer: boolean,
): TicketFeePreviewState {
  const fees = useEventFees();
  const preview = useMemo(
    () =>
      fees
        ? computeFeePreview(
            Math.round(priceRupees * 100),
            fees,
            passFeeToCustomer,
          )
        : null,
    [fees, priceRupees, passFeeToCustomer],
  );
  return { fees, preview };
}
