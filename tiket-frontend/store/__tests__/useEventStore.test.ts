import { beforeEach, describe, expect, test } from "bun:test";
import { useEventStore } from "@/store/useEventStore";
import type { Event } from "@/types/event";

const fees = { platformFeePercent: 4, gatewayFeePercent: 2.7 };
const event = { id: "evt-1", title: "Launch", fees } as Event;

describe("useEventStore fees", () => {
  beforeEach(() => {
    useEventStore.setState({ event: null, fees: null });
  });

  test("setFees stores the server fee rates", () => {
    useEventStore.getState().setFees(fees);
    expect(useEventStore.getState().fees).toEqual(fees);
  });

  test("updateEventLocally with a PATCH response keeps the fees", () => {
    useEventStore.getState().setEvent(event);
    useEventStore.getState().setFees(fees);
    useEventStore.getState().updateEventLocally({ title: "Renamed" });
    expect(useEventStore.getState().fees).toEqual(fees);
    expect(useEventStore.getState().event?.title).toBe("Renamed");
  });
});