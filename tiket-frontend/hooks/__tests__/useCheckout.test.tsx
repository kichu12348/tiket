import "@/happydom";
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { AxiosError } from "axios";
import { act, renderHook, waitFor } from "@testing-library/react";
import api from "@/lib/api";
import { API_ENDPOINTS } from "@/constants/config";
import type { CreateOrderPayload } from "@/types/order";
import { useCheckout } from "../useCheckout";

const eventId = "evt-1";
const payload: CreateOrderPayload = {
  eventId,
  ticketTypeId: "tt-1",
  formResponses: [{ fieldId: "field-name", responseValue: "Priya" }],
  code: "SAVE10",
};

describe("useCheckout", () => {
  const spies: { mockRestore: () => void }[] = [];
  afterEach(() => {
    for (const spy of spies) spy.mockRestore();
    spies.length = 0;
  });

  test("creates a free order from the flat payload", async () => {
    const get = spyOn(api, "get").mockResolvedValue({
      data: {
        hasActiveOrder: true,
        order: { id: "ord-1", status: "completed", ticketId: "tkt-1" },
      },
    } as never);
    const post = spyOn(api, "post").mockResolvedValue({
      data: {
        order: { id: "ord-1", status: "completed", totalAmount: "0.00" },
        ticketId: "tkt-1",
        razorpayOrder: null,
      },
    } as never);
    spies.push(get, post);
    const { result } = renderHook(() => useCheckout(eventId, null));
    await act(async () => {
      await result.current.submitCheckout(payload);
    });
    expect(post).toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.CREATE,
      payload,
      expect.objectContaining({
        headers: expect.objectContaining({
          "Idempotency-Key": expect.any(String),
        }),
      }),
    );
    expect("purchases" in (post.mock.calls[0]?.[1] as object)).toBe(false);
    expect(result.current.completedTicketId).toBe("tkt-1");
  });

  test("refreshes the event order status when checkout answers 409", async () => {
    const get = spyOn(api, "get").mockResolvedValue({
      data: {
        hasActiveOrder: true,
        order: { id: "ord-9", status: "completed", ticketId: "tkt-9" },
      },
    } as never);
    const post = spyOn(api, "post").mockRejectedValue(
      new AxiosError("Conflict", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 409,
        data: { error: "You are already registered for this event." },
      } as never),
    );
    spies.push(get, post);
    const { result } = renderHook(() => useCheckout(eventId, null));
    await act(async () => {
      await result.current.submitCheckout(payload);
    });
    await waitFor(() =>
      expect(result.current.activeOrder?.ticketId).toBe("tkt-9"),
    );
    expect(get).toHaveBeenCalledWith(API_ENDPOINTS.ORDERS.GET(eventId));
    expect(result.current.errorMessage).toBe(
      "You are already registered for this event.",
    );
    expect(result.current.orderResponse).toBeNull();
  });
});