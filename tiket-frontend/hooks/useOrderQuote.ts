import { useCallback, useEffect, useRef, useState } from "react";
import { quoteOrder } from "@/api/orders";
import { getErrorMessage } from "@/lib/errors";
import type { Quote, QuoteCoupon } from "@/types/commerce";
import type { PurchaseFormResponse } from "@/types/order";

export interface UseOrderQuoteOptions {
  enabled: boolean;
  eventId: string;
  ticketTypeId: string | null;
  formResponses?: PurchaseFormResponse[];
  initialCouponCode?: string;
}

export function useOrderQuote({
  enabled,
  eventId,
  ticketTypeId,
  formResponses,
  initialCouponCode = "",
}: UseOrderQuoteOptions) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [couponCode, setCouponCode] = useState(initialCouponCode);
  const [appliedCode, setAppliedCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<QuoteCoupon | null>(null);
  const [couponError, setCouponError] = useState("");
  const requestIdRef = useRef(0);

  const fetchQuote = useCallback(
    async (codeToSend?: string): Promise<Quote | null> => {
      if (!eventId || !ticketTypeId) return null;
      const currentRequestId = ++requestIdRef.current;
      setIsLoading(true);
      setQuoteError("");

      const trimmedCode = codeToSend?.trim() || undefined;
      try {
        const result = await quoteOrder({
          eventId,
          code: trimmedCode,
          purchases: [
            {
              ticketTypeId,
              formResponses,
            },
          ],
        });
        if (currentRequestId !== requestIdRef.current) return null;
        setQuote(result);
        setAppliedCoupon(result.coupon ?? null);
        return result;
      } catch (err) {
        if (currentRequestId !== requestIdRef.current) return null;
        const message = getErrorMessage(err);
        setQuoteError(message);
        return null;
      } finally {
        if (currentRequestId === requestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [eventId, ticketTypeId, formResponses],
  );

  useEffect(() => {
    if (!enabled || !ticketTypeId) return;
    void fetchQuote(appliedCode || undefined);
  }, [enabled, ticketTypeId, appliedCode, fetchQuote]);

  const applyCoupon = useCallback(
    async (rawCode?: string): Promise<boolean> => {
      if (!eventId || !ticketTypeId) return false;
      const trimmed = (rawCode ?? couponCode).trim();
      if (!trimmed) {
        setCouponError("Enter a coupon code.");
        return false;
      }

      const currentRequestId = ++requestIdRef.current;
      setIsLoading(true);
      setCouponError("");

      try {
        const result = await quoteOrder({
          eventId,
          code: trimmed,
          purchases: [
            {
              ticketTypeId,
              formResponses,
            },
          ],
        });
        if (currentRequestId !== requestIdRef.current) return false;
        setQuote(result);
        setAppliedCode(trimmed);
        setCouponCode(result.coupon?.code ?? trimmed);
        setAppliedCoupon(result.coupon ?? null);
        setQuoteError("");
        return true;
      } catch (err) {
        if (currentRequestId !== requestIdRef.current) return false;
        setCouponError(getErrorMessage(err));
        return false;
      } finally {
        if (currentRequestId === requestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [eventId, ticketTypeId, couponCode, formResponses],
  );

  const removeCoupon = useCallback(async () => {
    setCouponCode("");
    setAppliedCode("");
    setAppliedCoupon(null);
    setCouponError("");
    if (enabled && ticketTypeId) {
      await fetchQuote(undefined);
    }
  }, [enabled, ticketTypeId, fetchQuote]);

  const refreshQuote = useCallback(async () => {
    return fetchQuote(appliedCode || undefined);
  }, [appliedCode, fetchQuote]);

  return {
    quote,
    isLoading,
    quoteError,
    couponCode,
    setCouponCode,
    appliedCode,
    appliedCoupon,
    couponError,
    applyCoupon,
    removeCoupon,
    refreshQuote,
  };
}
