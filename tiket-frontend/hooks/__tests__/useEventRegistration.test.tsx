import "@/happydom";
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import api from "@/lib/api";
import { API_ENDPOINTS } from "@/constants/config";
import type { EventRegistration } from "@/types/registration";
import { useEventRegistration } from "../useEventRegistration";

const registration: EventRegistration = {
  eventId: "evt-1",
  status: "confirmed",
  location: { type: "online", details: null },
  tickets: [],
  orders: [],
};

function httpError(status: number, message: string) {
  return new AxiosError("failed", String(status), undefined, undefined, {
    status,
    data: { error: message },
  } as AxiosResponse);
}

describe("useEventRegistration", () => {
  const spies: { mockRestore: () => void }[] = [];
  afterEach(() => {
    for (const spy of spies) spy.mockRestore();
    spies.length = 0;
  });

  test("makes no request while signed out", async () => {
    const get = spyOn(api, "get").mockResolvedValue({
      data: registration,
    } as never);
    spies.push(get);
    const { result } = renderHook(() => useEventRegistration("evt-1", false));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.data).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  test("loads the registration from the event registration endpoint", async () => {
    const get = spyOn(api, "get").mockResolvedValue({
      data: registration,
    } as never);
    spies.push(get);
    const { result } = renderHook(() => useEventRegistration("evt-1", true));
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual(registration));
    expect(result.current.isLoading).toBe(false);
    expect(get).toHaveBeenCalledWith(
      API_ENDPOINTS.TICKETS.EVENT_REGISTRATION("evt-1"),
    );
  });

  test("exposes a 404 as the not-registered status code", async () => {
    spies.push(
      spyOn(api, "get").mockRejectedValue(
        httpError(404, "You are not registered for this event."),
      ),
    );
    const { result } = renderHook(() => useEventRegistration("evt-1", true));
    await waitFor(() => expect(result.current.statusCode).toBe(404));
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBe("You are not registered for this event.");
  });

  test("reports a server failure and recovers on refetch", async () => {
    const get = spyOn(api, "get")
      .mockRejectedValueOnce(httpError(500, "Internal Server Error"))
      .mockResolvedValue({ data: registration } as never);
    spies.push(get);
    const { result } = renderHook(() => useEventRegistration("evt-1", true));
    await waitFor(() => expect(result.current.statusCode).toBe(500));
    expect(result.current.error).toBe("Internal Server Error");

    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.data).toEqual(registration));
    expect(result.current.error).toBeNull();
    expect(get).toHaveBeenCalledTimes(2);
  });
});
