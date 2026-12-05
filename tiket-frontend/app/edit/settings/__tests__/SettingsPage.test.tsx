import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Event } from "@/types/event";

// mock.module is process-wide in bun (other tests mock the event store too),
// so give this file its own store and put back whatever was there before.
const previousStore = { ...(await import("@/store/useEventStore")) };

let currentEvent: Event | null = null;

interface StoreSnapshot {
  event: Event | null;
  updateEventLocally: (partial: Partial<Event>) => void;
}

function useTestEventStore(): StoreSnapshot;
function useTestEventStore<T>(selector: (state: StoreSnapshot) => T): T;
function useTestEventStore<T>(selector?: (state: StoreSnapshot) => T) {
  const snapshot: StoreSnapshot = {
    event: currentEvent,
    updateEventLocally: (partial) => {
      if (currentEvent) currentEvent = { ...currentEvent, ...partial };
    },
  };
  return selector ? selector(snapshot) : snapshot;
}

mock.module("@/store/useEventStore", () => ({
  useEventStore: useTestEventStore,
}));

const { default: EditSettingsPage } = await import("../page");

afterAll(() => {
  mock.module("@/store/useEventStore", () => previousStore);
});

const baseEvent: Event = {
  id: "evt-1",
  title: "Summit",
  description: null,
  coverImage: null,
  locationType: "online",
  locationDetails: null,
  startDate: "2026-06-01T09:00:00.000Z",
  endDate: "2026-06-01T18:00:00.000Z",
  timezone: "Asia/Kolkata",
  registrationStart: null,
  registrationEnd: null,
  theme: { preset: "minimal", mode: "dark", color: "#000000", fontFamily: "x" },
  requireApproval: false,
  capacity: 100,
  status: "draft",
  slug: "summit-2026",
  organizationId: "org-1",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("EditSettingsPage", () => {
  beforeEach(() => {
    currentEvent = baseEvent;
  });

  test("groups settings into link and registration sections", () => {
    render(<EditSettingsPage />);

    expect(screen.getByRole("heading", { name: "Settings" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Event link" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Registration" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Danger zone" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Delete event/i })).toBeNull();
  });

  test("save stays disabled until a setting changes", () => {
    render(<EditSettingsPage />);

    const save = screen.getByRole("button", {
      name: "Save changes",
    }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(screen.queryByText("You have unsaved changes")).toBeNull();

    fireEvent.click(screen.getByRole("switch"));

    expect(save.disabled).toBe(false);
    expect(screen.getByText("You have unsaved changes")).toBeDefined();
  });

  test("overbooking never goes below zero", () => {
    render(<EditSettingsPage />);

    const input = screen.getByLabelText(
      "Overbooking limit",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "-5" } });

    expect(input.value).toBe("0");
  });

  test("slug input is cleaned as you type and enables Update", () => {
    render(<EditSettingsPage />);

    const update = screen.getByRole("button", {
      name: "Update",
    }) as HTMLButtonElement;
    expect(update.disabled).toBe(true);

    const input = screen.getByLabelText("Event URL slug") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "My New Slug!" } });

    expect(input.value).toBe("my-new-slug");
    expect(update.disabled).toBe(false);
  });

  test("status offers draft, published and completed but not cancelled", () => {
    render(<EditSettingsPage />);

    // Radix menus open on pointer down, not click.
    fireEvent.pointerDown(screen.getByRole("button", { name: /Draft/ }), {
      button: 0,
      ctrlKey: false,
    });

    expect(screen.getByText("Published")).toBeDefined();
    expect(screen.getByText("Completed")).toBeDefined();
    expect(screen.queryByText("Cancelled")).toBeNull();
  });
});
