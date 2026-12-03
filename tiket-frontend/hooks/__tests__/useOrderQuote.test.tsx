import "@/happydom";
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";
import api from "@/lib/api";
import { API_ENDPOINTS } from "@/constants/config";
import { useOrderQuote } from "../useOrderQuote";

const eventId = "evt-1";
const ticketTypeId = "tt-1";
const formResponses = [{ fieldId: "field-name", responseValue: "Priya" }];
const quote = {
  totalPaise: 0,
  currency: "INR",
  lines: [],
  policy: { version: "zero-v1" },
  coupon: null,
};

describe("useOrderQuote", () => {
  const spies: { mockRestore: () => void }[] = [];
  afterEach(() => {
    for (const spy of spies) spy.mockRestore();
    spies.length = 0;
  });

  test("quotes a single ticket with the flat payload", async () => {
    const post = spyOn(api, "post").mockResolvedValue({ data: quote } as never);
    spies.push(post);
    renderHook(() =>
      useOrderQuote({ enabled: true, eventId, ticketTypeId, formResponses }),
    );
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledWith(API_ENDPOINTS.ORDERS.QUOTE, {
      eventId,
      ticketTypeId,
      formResponses,
      code: undefined,
    });
    const body = post.mock.calls[0]?.[1] as Record<string, unknown>;
    expect("purchases" in body).toBe(false);
  });

  test("sends the coupon code alongside the ticket and skips quoting without a ticket", async () => {
    const post = spyOn(api, "post").mockResolvedValue({ data: quote } as never);
    spies.push(post);
    const { result, rerender } = renderHook(
      (props: { ticket: string | null }) =>
        useOrderQuote({
          enabled: true,
          eventId,
          ticketTypeId: props.ticket,
          formResponses,
        }),
      { initialProps: { ticket: null as string | null } },
    );
    expect(post).not.toHaveBeenCalled();
    rerender({ ticket: ticketTypeId });
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    await act(async () => {
      await result.current.applyCoupon("SAVE10");
    });
    expect(post).toHaveBeenLastCalledWith(API_ENDPOINTS.ORDERS.QUOTE, {
      eventId,
      ticketTypeId,
      formResponses,
      code: "SAVE10",
    });
  });
});