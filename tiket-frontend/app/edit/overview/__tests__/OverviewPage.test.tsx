import "@/happydom";
import { describe, expect, test, mock, beforeEach } from "bun:test";
import React from "react";

// Bridge duplicate React instances between root @testing-library/react and frontend node_modules/react
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const rFrontend = require("react");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const rTesting = require(
    require.resolve("react", {
      paths: [require.resolve("@testing-library/react")],
    }),
  );
  const i1 =
    rFrontend.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const i2 =
    rTesting.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  if (i1 && i2 && i1 !== i2) {
    Object.defineProperty(i1, "H", {
      get() {
        return i2.H;
      },
      set(v) {
        i2.H = v;
      },
    });
    Object.defineProperty(i1, "A", {
      get() {
        return i2.A;
      },
      set(v) {
        i2.A = v;
      },
    });
  }
} catch {
  // Ignore if already unified
}

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { EventInsightsData } from "@/types/attendee";
import type { EventHost } from "@/api/events";
import EditOverviewPage from "@/app/edit/overview/page";

// --- Mock Data ---
const mockInsights: EventInsightsData = {
  summary: {
    totalRegistrations: 75,
    confirmedCount: 65,
    checkedInCount: 42,
    pendingApprovalCount: 10,
    cancelledOrDeclinedCount: 3,
    checkInRatePercent: 65,
    capacity: 100,
    remainingCapacity: 35,
    netRevenuePaise: 4990000, // ₹49,900
    totalRefundedPaise: 150000,
    couponOrdersCount: 5,
  },
  dailySeries: [
    { date: "2026-05-20", registrations: 10, revenuePaise: 500000 },
    { date: "2026-05-21", registrations: 15, revenuePaise: 900000 },
    { date: "2026-05-22", registrations: 20, revenuePaise: 1500000 },
    { date: "2026-05-23", registrations: 30, revenuePaise: 2090000 },
  ],
  hourlyCheckIns: [
    { hour: "09:00", count: 12 },
    { hour: "10:00", count: 24 },
    { hour: "11:00", count: 6 },
  ],
  tierBreakdown: [
    {
      ticketTypeId: "tt-early-1",
      name: "Early Bird VIP",
      sold: 40,
      capacity: 40,
      revenuePaise: 2000000,
      checkedIn: 28,
    },
    {
      ticketTypeId: "tt-gen-2",
      name: "General Admission",
      sold: 25,
      capacity: 60,
      revenuePaise: 2990000,
      checkedIn: 14,
    },
  ],
  recentActivity: [
    {
      id: "act-1",
      attendeeName: "Alice Wonderland",
      attendeeEmail: "alice@example.com",
      ticketTypeName: "Early Bird VIP",
      status: "used",
      timestamp: "2026-05-23T10:15:00.000Z",
    },
    {
      id: "act-2",
      attendeeName: "Bob Builder",
      attendeeEmail: "bob@example.com",
      ticketTypeName: "General Admission",
      status: "active",
      timestamp: "2026-05-23T09:40:00.000Z",
    },
  ],
  customInsightsConfig: [
    {
      id: "widget-diet",
      title: "Dietary Preferences",
      fieldId: "field-diet",
      chartType: "donut",
      filterStatus: "all",
      filterTicketTypeId: null,
    },
    {
      id: "widget-workshops",
      title: "Workshop Track Selection",
      fieldId: "field-workshops",
      chartType: "bar",
      filterStatus: "all",
      filterTicketTypeId: null,
    },
    {
      id: "widget-rating",
      title: "Attendee Rating",
      fieldId: "field-rating",
      chartType: "stat",
      filterStatus: "all",
      filterTicketTypeId: null,
    },
  ],
  formFieldAnalytics: [
    {
      fieldId: "field-diet",
      label: "Dietary Preference",
      fieldType: "single_select",
      totalResponses: 4,
      distribution: [
        { value: "Vegetarian", count: 3, percentage: 75 },
        { value: "Non-Vegetarian", count: 1, percentage: 25 },
      ],
      averageNumeric: null,
      rawResponses: [
        {
          ticketId: "t1",
          ticketTypeId: "tt-early-1",
          isCheckedIn: true,
          status: "used",
          values: ["Vegetarian"],
        },
        {
          ticketId: "t2",
          ticketTypeId: "tt-early-1",
          isCheckedIn: true,
          status: "used",
          values: ["Vegetarian"],
        },
        {
          ticketId: "t3",
          ticketTypeId: "tt-gen-2",
          isCheckedIn: false,
          status: "active",
          values: ["Vegetarian"],
        },
        {
          ticketId: "t4",
          ticketTypeId: "tt-gen-2",
          isCheckedIn: true,
          status: "used",
          values: ["Non-Vegetarian"],
        },
      ],
    },
    {
      fieldId: "field-workshops",
      label: "Workshop Track",
      fieldType: "multi_select",
      totalResponses: 2,
      distribution: [
        { value: "AI Agents", count: 2, percentage: 100 },
        { value: "Next.js 16", count: 1, percentage: 50 },
      ],
      averageNumeric: null,
      rawResponses: [
        {
          ticketId: "t1",
          ticketTypeId: "tt-early-1",
          isCheckedIn: true,
          status: "used",
          values: ["AI Agents", "Next.js 16"],
        },
        {
          ticketId: "t2",
          ticketTypeId: "tt-early-1",
          isCheckedIn: true,
          status: "used",
          values: ["AI Agents"],
        },
      ],
    },
    {
      fieldId: "field-rating",
      label: "Event Rating",
      fieldType: "rating",
      totalResponses: 2,
      distribution: [
        { value: "5", count: 1, percentage: 50 },
        { value: "4", count: 1, percentage: 50 },
      ],
      averageNumeric: 4.5,
      rawResponses: [
        {
          ticketId: "t1",
          ticketTypeId: "tt-early-1",
          isCheckedIn: true,
          status: "used",
          values: ["5"],
          numericValue: 5,
        },
        {
          ticketId: "t2",
          ticketTypeId: "tt-early-1",
          isCheckedIn: true,
          status: "used",
          values: ["4"],
          numericValue: 4,
        },
      ],
    },
  ],
};

const mockHosts: EventHost[] = [
  {
    id: "usr-creator",
    name: "Alex Organizer",
    avatarUrl: null,
    role: "Admin",
    displayTitle: null,
    isCreator: true,
  },
];

const mockEvent = {
  id: "evt-test-101",
  title: "Global AI Summit 2026",
  slug: "global-ai-summit-2026",
  status: "published",
  startDate: "2026-06-01T09:00:00.000Z",
  endDate: "2026-06-01T18:00:00.000Z",
  locationType: "hybrid",
  locationDetails: JSON.stringify({
    name: "Palace Grounds",
    address: "Bengaluru, India",
  }),
  capacity: 100,
  requireApproval: true,
  customInsightsConfig: [
    {
      id: "widget-diet",
      title: "Dietary Preferences",
      fieldId: "field-diet",
      chartType: "donut",
      filterStatus: "all",
      filterTicketTypeId: null,
    },
    {
      id: "widget-workshops",
      title: "Workshop Track Selection",
      fieldId: "field-workshops",
      chartType: "bar",
      filterStatus: "all",
      filterTicketTypeId: null,
    },
    {
      id: "widget-rating",
      title: "Attendee Rating",
      fieldId: "field-rating",
      chartType: "stat",
      filterStatus: "all",
      filterTicketTypeId: null,
    },
  ],
  formFieldAnalytics: [
    {
      fieldId: "field-diet",
      label: "Dietary Preference",
      fieldType: "single_select",
      totalResponses: 4,
      distribution: [
        { value: "Vegetarian", count: 3, percentage: 75 },
        { value: "Non-Vegetarian", count: 1, percentage: 25 },
      ],
      averageNumeric: null,
      rawResponses: [
        {
          ticketId: "t1",
          ticketTypeId: "tt-early-1",
          isCheckedIn: true,
          status: "used",
          values: ["Vegetarian"],
        },
        {
          ticketId: "t2",
          ticketTypeId: "tt-early-1",
          isCheckedIn: true,
          status: "used",
          values: ["Vegetarian"],
        },
        {
          ticketId: "t3",
          ticketTypeId: "tt-gen-2",
          isCheckedIn: false,
          status: "active",
          values: ["Vegetarian"],
        },
        {
          ticketId: "t4",
          ticketTypeId: "tt-gen-2",
          isCheckedIn: true,
          status: "used",
          values: ["Non-Vegetarian"],
        },
      ],
    },
    {
      fieldId: "field-workshops",
      label: "Workshop Track",
      fieldType: "multi_select",
      totalResponses: 2,
      distribution: [
        { value: "AI Agents", count: 2, percentage: 100 },
        { value: "Next.js 16", count: 1, percentage: 50 },
      ],
      averageNumeric: null,
      rawResponses: [
        {
          ticketId: "t1",
          ticketTypeId: "tt-early-1",
          isCheckedIn: true,
          status: "used",
          values: ["AI Agents", "Next.js 16"],
        },
        {
          ticketId: "t2",
          ticketTypeId: "tt-early-1",
          isCheckedIn: true,
          status: "used",
          values: ["AI Agents"],
        },
      ],
    },
    {
      fieldId: "field-rating",
      label: "Event Rating",
      fieldType: "rating",
      totalResponses: 2,
      distribution: [
        { value: "5", count: 1, percentage: 50 },
        { value: "4", count: 1, percentage: 50 },
      ],
      averageNumeric: 4.5,
      rawResponses: [
        {
          ticketId: "t1",
          ticketTypeId: "tt-early-1",
          isCheckedIn: true,
          status: "used",
          values: ["5"],
          numericValue: 5,
        },
        {
          ticketId: "t2",
          ticketTypeId: "tt-early-1",
          isCheckedIn: true,
          status: "used",
          values: ["4"],
          numericValue: 4,
        },
      ],
    },
  ],
};

// --- Mocks ---
mock.module("@/hooks/useLiveEvent", () => ({
  useLiveEvent: mock(),
  useEventRevision: () => 0,
}));

mock.module("@/hooks/useAvailability", () => ({
  useAvailability: () => ({ remaining: 35 }),
}));

mock.module("@/store/useEventStore", () => ({
  useEventStore: () => ({ event: mockEvent }),
}));

const mockGetEventInsights = mock(async () => mockInsights);
const mockGetEventHosts = mock(async () => mockHosts);
mock.module("@/api/attendees", () => ({
  getEventInsights: mockGetEventInsights,
  getAttendees: mock(async () => ({ attendees: [], total: 0 })),
  getAttendeeStats: mock(async () => ({})),
}));

mock.module("@/api/events", () => ({
  getEventHosts: mockGetEventHosts,
}));

mock.module("sonner", () => ({
  toast: {
    success: mock(),
    error: mock(),
  },
}));

describe("OverviewPage (Lu.ma / MakeMyPass caliber Dashboard)", () => {
  beforeEach(() => {
    mockGetEventInsights.mockClear();
    mockGetEventHosts.mockClear();
  });

  test("1. Renders event title, status and the At a Glance card", async () => {
    render(<EditOverviewPage />);

    expect(screen.getByText("Global AI Summit 2026")).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("/ 100")).toBeInTheDocument();
    });

    // Guests against capacity, with pending folded into the caption
    expect(screen.getByText("65% full and 10 pending")).toBeInTheDocument();

    // Check-ins
    expect(screen.getByText("Checked in")).toBeInTheDocument();
    expect(screen.getByText("of 65")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();

    // Money lives on the Finance page
    expect(screen.queryByText("Net Revenue")).toBeNull();
    expect(screen.queryByText("Remaining Capacity")).toBeNull();
  });

  test("2. Shows approvals under Needs attention with a link to pending attendees", async () => {
    render(<EditOverviewPage />);

    const link = await screen.findByRole("link", { name: /Review/i });
    expect(link.getAttribute("href")).toBe(
      "/edit/evt-test-101/attendees?status=pending_approval",
    );
    expect(
      screen.getByText("10 registrations are waiting for your approval."),
    ).toBeInTheDocument();
    // A published event with a venue and tickets has nothing else to flag.
    expect(screen.queryByText(/venue is missing/i)).toBeNull();
    expect(screen.queryByText(/is a draft/i)).toBeNull();
  });

  test("3. Does not render the registrations trend chart", async () => {
    render(<EditOverviewPage />);

    await waitFor(() => {
      expect(screen.getByText("Recent Registrations")).toBeInTheDocument();
    });

    expect(screen.queryByText(/total registrations/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "7D" })).toBeNull();
  });

  test("5. Splits guests by ticket tier and marks a sold out tier", async () => {
    render(<EditOverviewPage />);

    await waitFor(() => {
      expect(screen.getByRole("img", { name: "Guests by ticket tier" })).toBeInTheDocument();
    });

    expect(screen.getAllByText("Early Bird VIP").length).toBeGreaterThan(0);
    expect(screen.getAllByText("General Admission").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Sold out").length).toBe(1);

    // Replaced by the segmented bar above.
    expect(screen.queryByText("Ticket Tiers")).toBeNull();
    expect(screen.queryByText("Capacity Utilization")).toBeNull();
  });

  test("6. No longer renders check-in velocity or the admission funnel", async () => {
    render(<EditOverviewPage />);

    await waitFor(() => {
      expect(screen.getByText("Checked in")).toBeInTheDocument();
    });

    expect(screen.queryByText("Check-In Velocity")).toBeNull();
    expect(screen.queryByText("Admission Funnel")).toBeNull();
  });

  test("7. Renders recent registrations without email addresses", async () => {
    render(<EditOverviewPage />);

    await waitFor(() => {
      expect(screen.getByText("Recent Registrations")).toBeInTheDocument();
    });

    expect(screen.getByText("Alice Wonderland")).toBeInTheDocument();
    expect(screen.getByText("Bob Builder")).toBeInTheDocument();
    expect(screen.queryByText("alice@example.com")).toBeNull();
    expect(screen.getAllByText("Checked In").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Active").length).toBeGreaterThan(0);
  });

  test("8. Share opens a modal with the copy link, share links and a QR code", async () => {
    const writeTextMock = mock(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      writable: true,
      configurable: true,
    });

    render(<EditOverviewPage />);

    // Nothing is shown inline until Share is clicked.
    expect(screen.queryByRole("button", { name: /Copy link/i })).toBeNull();
    expect(screen.queryByTestId("event-qr")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Share event" }));

    const copyBtn = await screen.findByRole("button", { name: /Copy link/i });
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalled();
    });
    expect(String(writeTextMock.mock.calls[0]?.[0])).toContain(
      "/global-ai-summit-2026",
    );

    expect(screen.getByTestId("event-qr")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Download QR/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "WhatsApp" }).getAttribute("href"),
    ).toContain("https://wa.me/");
  });

  test("9. Stacks Recent Registrations above Hosts and leaves registration answers to the Operations tab", async () => {
    render(<EditOverviewPage />);

    const recent = await screen.findByText("Recent Registrations");
    const hosts = screen.getByText("Hosts");
    expect(
      recent.compareDocumentPosition(hosts) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(screen.queryByText("Registration Answers")).toBeNull();
    expect(screen.queryByText("Custom Form Insights")).toBeNull();
    expect(screen.queryByRole("button", { name: /Add Form Insight/i })).toBeNull();
  });
});