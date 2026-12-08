import api from "@/lib/api";
import { API_ENDPOINTS, ORDER_TOKEN_HEADER } from "@/constants/config";
import type { Quote } from "@/types/commerce";
import type { CreateOrderPayload, CreateOrderResponse } from "@/types/order";

export const quoteOrder = async (
  payload: CreateOrderPayload,
): Promise<Quote> => {
  const response = await api.post(API_ENDPOINTS.ORDERS.QUOTE, payload);
  return response.data;
};

export const createOrder = async (
  payload: CreateOrderPayload,
  key = crypto.randomUUID(),
): Promise<CreateOrderResponse> => {
  const response = await api.post(API_ENDPOINTS.ORDERS.CREATE, payload, {
    headers: { "Idempotency-Key": key },
  });
  return response.data;
};

export interface EventOrderStatusResponse {
  hasActiveOrder: boolean;
  order: {
    id: string;
    status: "pending" | "completed" | "pending_approval";
    totalAmount: string;
    ticketId: string | null;
    ticketTypeName: string | null;
    passes?: { ticketId: string; ticketTypeName: string }[];
  } | null;
}

function orderTokenHeaders(orderToken?: string) {
  return orderToken ? { [ORDER_TOKEN_HEADER]: orderToken } : undefined;
}
/** Asks whether an email may register for the event; rejects with the reason. */
export async function checkRegistrationEmail(
  eventId: string,
  email: string,
): Promise<void> {
  await api.post(API_ENDPOINTS.ORDERS.CHECK_EMAIL, { eventId, email });
}
export async function getEventOrderStatus(
  eventId: string,
  orderToken?: string,
): Promise<EventOrderStatusResponse> {
  return (
    await api.get(API_ENDPOINTS.ORDERS.GET(eventId), {
      headers: orderTokenHeaders(orderToken),
    })
  ).data;
}

export async function getOrder(id: string): Promise<CreateOrderResponse> {
  return (await api.get(API_ENDPOINTS.ORDERS.GET(id))).data;
}
export async function resumeOrder(key: string): Promise<CreateOrderResponse> {
  return (await api.get(API_ENDPOINTS.ORDERS.RESUME(key))).data;
}
export async function cancelOrder(
  id: string,
  orderToken?: string,
): Promise<{ success: boolean; cancelled?: boolean }> {
  return (
    await api.post(API_ENDPOINTS.ORDERS.CANCEL(id), undefined, {
      headers: orderTokenHeaders(orderToken),
    })
  ).data;
}
