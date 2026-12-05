import { describe, it, expect, mock, beforeEach } from "bun:test";
import { render, screen, within } from "@testing-library/react";
import React from "react";
import type { Event } from "@/types/event";
import { testRouterState } from "@/testing-library";
import type { EventHost } from "../api/eventApi";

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

const renderWith = (hosts: EventHost[]) => {
  testRouterState.loaderData = {
    event,
    user: null,
    hosts,
    availability: { available: true, tiers: [] },
  };
  render(<EventPage />);
};

describe("Event page Hosted By section", () => {
  beforeEach(() => {
    testRouterState.search = {};
  });

  it("renders hosts with avatar images, initials fallback and subtitles", () => {
    renderWith([
      {
        id: "org-1",
        name: "Olivia Organizer",
        avatarUrl: "https://cdn.example.com/olivia.png",
        role: "Creator",
        displayTitle: null,
        isCreator: true,
      },
      {
        id: "user-2",
        name: "Bob Builder",
        avatarUrl: null,
        role: "Co-host",
        displayTitle: "Head of Community",
        isCreator: false,
      },
      {
        id: "user-3",
        name: "carol",
        avatarUrl: null,
        role: "Volunteer",
        displayTitle: null,
        isCreator: false,
      },
    ]);

    const section = screen.getByTestId("event-hosts");
    expect(within(section).getByText("Hosted By")).toBeDefined();

    const items = within(section).getAllByTestId("event-host");
    expect(items).toHaveLength(3);

    const avatar = within(items[0]!).getByTestId("event-host-avatar");
    expect(avatar.getAttribute("src")).toBe(
      "https://cdn.example.com/olivia.png",
    );
    expect(within(items[0]!).getByText("Olivia Organizer")).toBeDefined();
    expect(within(items[0]!).queryByText("Creator")).toBeNull();

    expect(within(items[1]!).getByTestId("event-host-initials").textContent).toBe(
      "BB",
    );
    expect(within(items[1]!).getByText("Head of Community")).toBeDefined();

    expect(within(items[2]!).getByTestId("event-host-initials").textContent).toBe(
      "C",
    );
    expect(within(items[2]!).getByText("Volunteer")).toBeDefined();
  });

  it("omits the section when there are no public hosts", () => {
    renderWith([]);
    expect(screen.queryByTestId("event-hosts")).toBeNull();
  });
});
