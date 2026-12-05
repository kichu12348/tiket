import { describe, expect, test } from "bun:test";
import { renderHook } from "@testing-library/react";
import type { TicketType } from "@/types/ticketType";
import { useTicketSettingsState } from "../useTicketSettingsState";

function ticketWithDescription(description: string | null): TicketType {
  return { id: "t1", name: "VIP", description } as unknown as TicketType;
}

describe("useTicketSettingsState description", () => {
  test("opens an old rich text description as plain text", () => {
    const { result } = renderHook(() =>
      useTicketSettingsState({
        initialTicket: ticketWithDescription("<p>Front row</p><p>Free drinks</p>"),
      }),
    );

    expect(result.current.description).toBe("Front row\nFree drinks");
  });

  test("keeps a plain description as it was written", () => {
    const { result } = renderHook(() =>
      useTicketSettingsState({
        initialTicket: ticketWithDescription("Front row\nFree drinks"),
      }),
    );

    expect(result.current.description).toBe("Front row\nFree drinks");
  });
});
