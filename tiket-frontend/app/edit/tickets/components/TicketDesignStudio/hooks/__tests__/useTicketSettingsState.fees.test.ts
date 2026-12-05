import { beforeEach, describe, expect, mock, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import type { EventFees } from "@/types/event";
import type { TicketType } from "@/types/ticketType";

// Other test files replace the event store module for the whole run, so feed
// the rates through useEventFees instead of the store.
let mockFees: EventFees | null = null;
mock.module("@/hooks/useEventFees", () => ({ useEventFees: () => mockFees }));

const { useTicketSettingsState } = await import("../useTicketSettingsState");

const paidTicket = {
  id: "t1",
  name: "VIP",
  price: "100",
  passFeeToCustomer: true,
} as unknown as TicketType;

describe("useTicketSettingsState fee preview", () => {
  beforeEach(() => {
    mockFees = { platformFeePercent: 4, gatewayFeePercent: 2.7 };
  });

  test("uses the server rates and charges the buyer both fees and keeps the organizer whole", () => {
    const { result } = renderHook(() =>
      useTicketSettingsState({ initialTicket: paidTicket }),
    );
    expect(result.current.fees).toEqual({
      platformFeePercent: 4,
      gatewayFeePercent: 2.7,
    });
    expect(result.current.preview?.customerPaysPaise).toBe(10689);
    expect(result.current.preview?.organizerReceivesPaise).toBe(10000);
    expect(result.current.includedProcessingFeePaise).toBe(689);
  });

  test("recalculates when the host absorbs the fee", () => {
    const { result } = renderHook(() =>
      useTicketSettingsState({ initialTicket: paidTicket }),
    );
    act(() => result.current.setPassFeeToCustomer(false));
    expect(result.current.preview?.customerPaysPaise).toBe(10000);
    expect(result.current.preview?.organizerReceivesPaise).toBe(9330);
    // The label still shows what including the fees would add.
    expect(result.current.includedProcessingFeePaise).toBe(689);
  });

  test("has no preview until the fee rates are loaded", () => {
    mockFees = null;
    const { result } = renderHook(() =>
      useTicketSettingsState({ initialTicket: paidTicket }),
    );
    expect(result.current.fees).toBeNull();
    expect(result.current.preview).toBeNull();
    expect(result.current.includedProcessingFeePaise).toBeNull();
  });
});
