import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import type { Event } from "@/types/event";
import { testRouterState } from "@/testing-library";
import api from "@/lib/api";
import { API_ENDPOINTS } from "@/constants/config";
import type { EventHost } from "@/api/events";

mock.module("../components/EventLocation", () => ({
  default: () => <div data-testid="mock-event-location" />,
}));

import EventPage from "@/app/[eventSlug]/page";

const event = {
  id: "evt-1",
  title: "Tech Summit",
  description: "<p>Hello</p>",
  coverImage: null,
  theme: {
    preset: "minimal",
    mode: "dark",
    color: "#000000",
    extractedPalette: null,
    fontFamily: "'Inter', sans-serif",
  },
  locationType: "online",
  locationDetails: { link: "https://meet.google.com/abc" },
  socialLinks: null,
  startDate: "2026-12-01T10:00:00.000Z",
  endDate: "2026-12-01T18:00:00.000Z",
  timezone: "UTC",
  registrationStart: "2026-11-01T10:00:00.000Z",
  registrationEnd: "2026-11-30T10:00:00.000Z",
  requireApproval: false,
  capacity: 200,
  status: "published",
  slug: "tech-summit",
  organizationId: "org-1",
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
} as unknown as Event;

const host = (overrides: Partial<EventHost> & { id: string; name: string }): EventHost => ({
  avatarUrl: null,
  role: "Co-host",
  displayTitle: null,
  isCreator: false,
  ...overrides,
});

let getSpy: ReturnType<typeof spyOn> | null = null;
let hostsRequest: Promise<{ data: EventHost[] }> | null = null;

const stubHosts = (hosts: EventHost[] | Promise<{ data: EventHost[] }>) => {
  hostsRequest = Array.isArray(hosts) ? Promise.resolve({ data: hosts }) : hosts;
  getSpy = spyOn(api, "get").mockImplementation((async (url: string) => {
    if (url === API_ENDPOINTS.EVENTS.HOSTS(event.id)) return hostsRequest;
    throw new Error("not stubbed");
  }) as never);
};

const settle = () =>
  act(async () => {
    await hostsRequest?.catch(() => undefined);
  });

const renderPage = () => {
  testRouterState.loaderData = {
    event,
    user: null,
    availability: { available: true, tiers: [] },
  };
  render(<EventPage />);
};

const originalImage = window.Image;
class LoadingImage extends EventTarget {
  referrerPolicy = "";
  crossOrigin: string | null = null;
  complete = false;
  naturalWidth = 1;
  set src(_value: string) {
    this.complete = true;
    queueMicrotask(() => this.dispatchEvent(new Event("load")));
  }
}
describe("Event page Hosted By section", () => {
  beforeEach(() => {
    testRouterState.search = {};
    window.Image = LoadingImage as unknown as typeof window.Image;
  });
  afterEach(() => {
    getSpy?.mockRestore();
    getSpy = null;
    window.Image = originalImage;
  });

  it("shows a skeleton while hosts load, then replaces it with the avatars", async () => {
    let resolve!: (value: { data: EventHost[] }) => void;
    stubHosts(new Promise((r) => (resolve = r)));
    renderPage();
    expect(screen.getByTestId("event-hosts-skeleton")).toBeDefined();
    resolve({ data: [host({ id: "user-2", name: "Bob Builder" })] });
    await settle();
    expect(screen.queryByTestId("event-hosts-skeleton")).toBeNull();
    expect(screen.getAllByTestId("event-host")).toHaveLength(1);
  });

  it("renders avatar images and initials fallbacks with a stable colour per host", async () => {
    stubHosts([
      host({
        id: "org-1",
        name: "Olivia Organizer",
        avatarUrl: "https://cdn.example.com/olivia.png",
        role: "Creator",
        isCreator: true,
      }),
      host({ id: "user-2", name: "Bob Builder", displayTitle: "Head of Community" }),
      host({ id: "user-3", name: "carol" }),
    ]);
    renderPage();
    const section = await screen.findByTestId("event-hosts");
    await waitFor(() => expect(within(section).getAllByTestId("event-host")).toHaveLength(3));
    expect(within(section).getByText("Hosted By")).toBeDefined();
    const items = within(section).getAllByTestId("event-host");
    await waitFor(() =>
      expect(within(items[0]!).getByTestId("event-host-avatar").getAttribute("src")).toBe(
        "https://cdn.example.com/olivia.png",
      ),
    );
    expect(within(items[1]!).getByTestId("event-host-initials").textContent).toBe("BB");
    expect(within(items[2]!).getByTestId("event-host-initials").textContent).toBe("C");
    expect(items[1]!.getAttribute("title")).toBe("Head of Community");
    expect(within(section).getByText("Olivia Organizer, Bob Builder & carol")).toBeDefined();
    expect(within(section).queryByTestId("event-hosts-overflow")).toBeNull();
  });

  it("shows three avatars and a +N bubble when there are more than three hosts", async () => {
    stubHosts(
      ["Ann", "Ben", "Cy", "Di", "Ed"].map((name) => host({ id: `h-${name}`, name })),
    );
    renderPage();
    const section = await screen.findByTestId("event-hosts");
    await waitFor(() => expect(within(section).getAllByTestId("event-host")).toHaveLength(3));
    expect(within(section).getByTestId("event-hosts-overflow").textContent).toBe("+2");
    expect(within(section).getByText("Ann, Ben, Cy & 2 others")).toBeDefined();
  });

  it("omits the section when there are no public hosts", async () => {
    stubHosts([]);
    renderPage();
    await settle();
    expect(screen.queryByTestId("event-hosts")).toBeNull();
  });

  it("omits the section when the hosts request fails", async () => {
    stubHosts(Promise.reject(new Error("network")));
    renderPage();
    await settle();
    expect(screen.queryByTestId("event-hosts")).toBeNull();
  });
});