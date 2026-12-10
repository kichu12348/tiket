import { useCallback, useEffect, useRef, useState } from "react";
import {
  createOrder,
  getEventOrderStatus,
  type EventOrderStatusResponse,
} from "@/api/orders";
import { verifyPayment } from "@/api/payments";
import { cancelPendingOrder, loadRazorpayScript } from "@/lib/razorpay";
import {
  readRegistrationMarker,
  writeRegistrationMarker,
} from "@/lib/registrationMarker";
import { getErrorMessage, getErrorStatus } from "@/lib/errors";
import type { CreateOrderPayload, CreateOrderResponse } from "@/types/order";

export type ActiveBuyerOrder = NonNullable<EventOrderStatusResponse["order"]>;

export interface CheckoutUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
}

export function useCheckout(eventId: string, user: CheckoutUser | null) {
  const [activeOrder, setActiveOrder] = useState<ActiveBuyerOrder | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [completedTicketId, setCompletedTicketId] = useState<string | null>(
    null,
  );
  const [createdOrderResponse, setCreatedOrderResponse] =
    useState<CreateOrderResponse | null>(null);

  // A guest has no login. The order token from createOrder is what lets them
  // follow that one order (status, payment verification, cancelling the hold).
  const orderTokenRef = useRef<string | undefined>(undefined);
  const fetchActiveOrder = useCallback(
    async (orderId?: string) => {
      if (!eventId) return null;
      const orderToken = orderTokenRef.current;
      // Nothing to look up for a visitor who is neither signed in nor mid-order.
      if (!user && !orderToken) return null;
      try {
        const res: EventOrderStatusResponse = await getEventOrderStatus(
          orderId ?? eventId,
          orderToken,
        );
        if (res.hasActiveOrder && res.order) {
          setActiveOrder(res.order);
          if (!user && res.order.status !== "pending") {
            writeRegistrationMarker(eventId, {
              id: res.order.id,
              status: res.order.status,
              totalAmount: res.order.totalAmount,
              ticketId: res.order.ticketId,
              ticketTypeName: res.order.ticketTypeName,
            });
          }
          if (res.order.status === "completed" && res.order.ticketId) {
            setCompletedTicketId(res.order.ticketId);
          }
          return res.order;
        }
        return null;
      } catch {
        return null;
      }
    },
    [eventId, user],
  );

  // 1. Signed in: ask the server. Guest: remember that this browser registered.
  const checkActiveOrder = useCallback(async () => {
    if (!eventId) return null;
    if (!user) {
      const saved = readRegistrationMarker(eventId);
      if (saved) setActiveOrder(saved);
      return saved;
    }
    return fetchActiveOrder();
  }, [eventId, user, fetchActiveOrder]);

  // A signed-in visitor's existing order is looked up on the server, so the card
  // would flash "Register" before turning into "Confirmed". Track which lookup has
  // finished instead of toggling a flag, so a new `user` object for the same
  // person cannot restart it. A guest's marker is read from storage in the same
  // tick, so there is nothing to wait for.
  const lookupKey = user && eventId ? `${eventId}:${user.id}` : null;
  const [checkedKey, setCheckedKey] = useState<string | null>(null);
  const isCheckingOrder = lookupKey !== null && checkedKey !== lookupKey;

  useEffect(() => {
    let ignore = false;
    void checkActiveOrder().finally(() => {
      if (!ignore) setCheckedKey(lookupKey);
    });
    return () => {
      ignore = true;
    };
  }, [checkActiveOrder, lookupKey]);

  // 2. Submit Checkout (Called ONLY when clicking the final Pay / Register button)
  const submitCheckout = useCallback(
    async (
      payload: CreateOrderPayload,
      authenticatedUser?: CheckoutUser | null,
    ): Promise<boolean> => {
      if (isSubmitting) return false;
      const effectiveUser = authenticatedUser ?? user;
      const effectiveStorageKey = `${effectiveUser?.id || "guest"}_${eventId}`;
      setIsSubmitting(true);
      setErrorMessage("");

      try {
        const orderResponse = await createOrder(payload);
        orderTokenRef.current = orderResponse.orderToken;
        setCreatedOrderResponse(orderResponse);

        const { order, ticketId, razorpayOrder } = orderResponse;
        const totalAmountNum = parseFloat(order.totalAmount || "0");
        const isFree = totalAmountNum === 0 || !razorpayOrder;

        if (isFree) {
          // Free order: completes immediately
          if (typeof window !== "undefined") {
            try {
              localStorage.removeItem(effectiveStorageKey);
              localStorage.removeItem(`guest_${eventId}`);
            } catch {}
          }
          if (ticketId && order.status === "completed") {
            setCompletedTicketId(ticketId);
          }
          await fetchActiveOrder(order.id);
          setIsSubmitting(false);
          return true;
        }

        // Paid order: open Razorpay modal
        await loadRazorpayScript();
        const RazorpayCtor = window.Razorpay;

        if (!RazorpayCtor) {
          throw new Error("Payment gateway SDK failed to load.");
        }

        return new Promise<boolean>((resolve) => {
          let paymentHandled = false;

          const rzp = new RazorpayCtor({
            key: razorpayOrder.keyId,
            amount: razorpayOrder.amount,
            currency: (razorpayOrder.currency || "INR") as "INR",
            name: "Tiket",
            order_id: razorpayOrder.id,
            prefill: {
              name: effectiveUser?.name || "",
              email: effectiveUser?.email || "",
              contact: effectiveUser?.phone || "",
            },
            handler: async (res) => {
              paymentHandled = true;
              try {
                await verifyPayment(
                  {
                    orderId: order.id,
                    razorpayOrderId: res.razorpay_order_id,
                    razorpayPaymentId: res.razorpay_payment_id,
                    razorpaySignature: res.razorpay_signature,
                    providerOrderId: res.razorpay_order_id,
                    providerPaymentId: res.razorpay_payment_id,
                    providerSignature: res.razorpay_signature,
                  },
                  orderTokenRef.current,
                );

                if (typeof window !== "undefined") {
                  try {
                    localStorage.removeItem(effectiveStorageKey);
                    localStorage.removeItem(`guest_${eventId}`);
                  } catch {}
                }

                if (ticketId) {
                  setCompletedTicketId(ticketId);
                }

                // Check active order ONCE immediately after payment verification
                await fetchActiveOrder(order.id);
                setIsSubmitting(false);
                resolve(true);
              } catch (err) {
                setErrorMessage(
                  `${getErrorMessage(err)}. Please check your passes or refresh.`,
                );
                setIsSubmitting(false);
                resolve(false);
              }
            },
            modal: {
              ondismiss: () => {
                if (!paymentHandled) {
                  // Buyer cancelled/dismissed modal: hard delete unpaid order
                  void cancelPendingOrder(order.id, orderTokenRef.current);
                  setIsSubmitting(false);
                  resolve(false);
                }
              },
            },
          });

          rzp.on("payment.failed", () => {
            if (!paymentHandled) {
              void cancelPendingOrder(order.id, orderTokenRef.current);
              setIsSubmitting(false);
              setErrorMessage("Payment failed or was declined by bank.");
              resolve(false);
            }
          });

          rzp.open();
        });
      } catch (err) {
        if (getErrorStatus(err) === 409) {
          // Already registered. Only a signed-in buyer can look the order up.
          await fetchActiveOrder();
        }
        setErrorMessage(getErrorMessage(err));
        setIsSubmitting(false);
        return false;
      }
    },
    [isSubmitting, user, eventId, fetchActiveOrder],
  );

  const resetCheckout = useCallback(() => {
    setIsSubmitting(false);
    setErrorMessage("");
    setCompletedTicketId(null);
    setCreatedOrderResponse(null);
  }, []);

  return {
    activeOrder,
    hasActiveOrder: Boolean(activeOrder),
    isCheckingOrder,
    isSubmitting,
    busy: isSubmitting,
    errorMessage,
    error: errorMessage,
    completedTicketId,
    orderResponse: createdOrderResponse,
    checkout: createdOrderResponse,
    submitCheckout,
    checkActiveOrder,
    refreshActiveOrder: fetchActiveOrder,
    resetCheckout,
  };
}
