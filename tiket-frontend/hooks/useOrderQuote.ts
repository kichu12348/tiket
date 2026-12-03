import { useCallback, useEffect, useRef, useState } from "react";
import { quoteOrder } from "@/api/orders";
import { getErrorMessage } from "@/lib/errors";
import type { Quote, QuoteCoupon } from "@/types/commerce";
import type { PurchaseItem } from "@/types/order";

export interface UseOrderQuoteOptions {
  enabled: boolean;
  eventId: string;
  purchases: PurchaseItem[];
  initialCouponCode?: string;
}

export function useOrderQuote({
  enabled,
  eventId,
  purchases,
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
      if (!eventId || purchases.length === 0) return null;
      const currentRequestId = ++requestIdRef.current;
      setIsLoading(true);
      setQuoteError("");
      setQuote(null);

      const trimmedCode = codeToSend?.trim() || undefined;
      try {
        const result = await quoteOrder({
          eventId,
          code: trimmedCode,
          purchases,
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
    [eventId, purchases],
  );

  useEffect(() => {
    if (!enabled || purchases.length === 0) return;
    void fetchQuote(appliedCode || undefined);
    return () => { requestIdRef.current += 1; };
  }, [enabled, purchases.length, appliedCode, fetchQuote]);

  const applyCoupon = useCallback(
    async (rawCode?: string): Promise<boolean> => {
      if (!eventId || purchases.length === 0) return false;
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
          purchases,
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
    [eventId, purchases, couponCode],
  );

  const removeCoupon = useCallback(async () => {
    setCouponCode("");
    setAppliedCode("");
    setAppliedCoupon(null);
    setCouponError("");
    if (enabled && purchases.length > 0) {
      await fetchQuote(undefined);
    }
  }, [enabled, purchases.length, fetchQuote]);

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
