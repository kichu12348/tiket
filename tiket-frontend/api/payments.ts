import type { CreateOrderResponse } from "@/types/order";
import api from "@/lib/api";
import { API_ENDPOINTS, ORDER_TOKEN_HEADER } from "@/constants/config";

export interface VerifyPaymentPayload {
  orderId: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  providerOrderId?: string;
  providerPaymentId?: string;
  providerSignature?: string;
  providerPayload?: Record<string, string>;
}

export const verifyPayment = async (
  payload: VerifyPaymentPayload,
  orderToken?: string,
): Promise<CreateOrderResponse> => {
  const response = await api.post(API_ENDPOINTS.PAYMENTS.VERIFY, payload, {
    headers: orderToken ? { [ORDER_TOKEN_HEADER]: orderToken } : undefined,
  });
  return response.data;
};
