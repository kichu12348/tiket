import { describe, expect, test } from "bun:test";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { Availability, AvailabilityTier } from "@/types/commerce";
import type { Event } from "@/types/event";
import RegistrationCard from "..";
import { parseTicketCart } from "../../../utils/ticketSelection";

const generalId = "11111111-1111-4111-8111-111111111111";
const secondId = "22222222-2222-4222-8222-222222222222";
const event: Event = {
  id: "event-id",
  title: "Event",
  description: null,
  coverImage: null,
  color: null,
  locationType: "online",
  locationDetails: null,
  startDate: "2099-01-01T10:00:00.000Z",
  endDate: "2099-01-01T18:00:00.000Z",
  timezone: "Asia/Kolkata",
  registrationStart: null,
  registrationEnd: null,
  fontFamily: "Inter",
  requireApproval: false,
  capacity: null,
  status: "published",
  slug: "test-event",
  organizationId: "org",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const generalAdmission: AvailabilityTier = {
  id: generalId,
  eventId: event.id,
  name: "  GENERAL ADMISSION ",
  description: null,
  price: "0.00",
  remaining: null,
  quantityLimit: null,
  saleStart: null,
  saleEnd: null,
  isRefundable: false,
  refundableUntil: null,
  isTransferable: false,
  maxTransfers: 0,
  sortOrder: 0,
  createdAt: event.createdAt,
  updatedAt: event.updatedAt,
};

const workshop: AvailabilityTier = {
  ...generalAdmission,
  id: secondId,
  name: "Workshop",
  price: "1499.00",
};

function availability(
  tiers: AvailabilityTier[],
  remaining: number | null = null,
): Availability {
  return { version: 1, remaining, serverTime: event.createdAt, tiers };
}

function currentSelection(name: string) {
  const href = screen.getByRole("link", { name }).getAttribute("href") ?? "";
  return new URL(href, "http://localhost").searchParams;
}

describe("RegistrationCard", () => {
  test("uses simple registration for no tiers and forwards the free General Admission ID when present", () => {
    const { rerender } = render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([])}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Registration" }),
    ).toBeInTheDocument();
    expect(currentSelection("Register").has("t")).toBe(false);
    rerender(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([generalAdmission])}
      />,
    );
    expect(currentSelection("Register").get("t")).toBe(generalId);
    expect(screen.queryByText("Ticket Price")).toBeNull();
  });

  test("shows low capacity and approval with Request to Join", () => {
    render(
      <RegistrationCard
        event={{ ...event, requireApproval: true }}
        user={null}
        availability={availability([generalAdmission], 1)}
      />,
    );
    expect(screen.getByText("1 Spot Remaining")).toBeInTheDocument();
    expect(screen.getByText("Approval Required")).toBeInTheDocument();
    expect(currentSelection("Request to Join").get("t")).toBe(generalId);
  });

  test.each([
    { ...workshop, name: "General Admission" },
    { ...workshop, price: "0.00" },
  ])("shows a single price for a ticketed tier", (tier) => {
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([tier])}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Get Tickets" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Ticket Price")).toBeInTheDocument();
    expect(
      screen.getByText(tier.price === "0.00" ? "Free" : "₹1,499.00"),
    ).toBeInTheDocument();
    expect(currentSelection("Get Ticket").get("t")).toBe(secondId);
  });

  test("allows keyboard selection in radio mode and skips tiers outside their sale window", async () => {
    const future = {
      ...workshop,
      id: "future",
      name: "Future",
      salesStart: "2098-01-01T00:00:00Z",
    };
    render(
      <RegistrationCard
        event={{ ...event, maxTicketsPerUser: 1 }}
        user={null}
        availability={availability([future, generalAdmission, workshop])}
      />,
    );
    const one = screen.getByRole("radio", { name: /General Admission/i });
    const two = screen.getByRole("radio", { name: /Workshop/i });
    expect(screen.getByRole("radio", { name: /Future/i })).toBeDisabled();
    expect(one).toBeChecked();
    expect(currentSelection("Get Ticket").get("t")).toBe(generalId);
    act(() => one.focus());
    fireEvent.keyDown(one, { key: "ArrowDown" });
    await waitFor(() => expect(two.getAttribute("aria-checked")).toBe("true"));
    fireEvent.keyUp(two, { key: "ArrowDown" });
    expect(currentSelection("Get Ticket").get("t")).toBe(secondId);
  });

  test("keeps duplicate names distinct and enforces per-tier and combined limits", () => {
    render(
      <RegistrationCard
        event={{ ...event, maxTicketsPerUser: 3 }}
        user={null}
        availability={availability(
          [
            { ...generalAdmission, name: "Workshop", maxPerUser: 1 },
            { ...workshop, description: "Includes lunch" },
          ],
          2,
        )}
      />,
    );
    const free = screen.getByRole("button", {
      name: "Add one Workshop (Free)",
    });
    const paid = screen.getByRole("button", {
      name: "Add one Workshop (₹1,499.00)",
    });
    expect(screen.getByText("Includes lunch")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Get Ticket" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Remove one/i })).toBeNull();
    fireEvent.click(free);
    expect(free).toBeDisabled();
    fireEvent.click(paid);
    expect(paid).toBeDisabled();
    expect(
      parseTicketCart(currentSelection("Get Ticket").get("cart") ?? ""),
    ).toEqual([
      { ticketTypeId: generalId, quantity: 1 },
      { ticketTypeId: secondId, quantity: 1 },
    ]);
    fireEvent.click(
      screen.getByRole("button", { name: "Remove one Workshop (Free)" }),
    );
    expect(
      screen.queryByRole("button", { name: "Remove one Workshop (Free)" }),
    ).toBeNull();
    expect(paid).toBeEnabled();
  });

  test("preserves sold-out rows, ignores hidden tiers, and caps the cart at 20", async () => {
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([
          generalAdmission,
          { ...workshop, remaining: 0 },
          { ...workshop, id: "hidden", name: "Hidden", isHidden: true },
        ])}
      />,
    );
    expect(screen.getByText("Sold Out")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Add one Workshop/ }),
    ).toBeDisabled();
    expect(screen.queryByText("Hidden")).toBeNull();
    const add = screen.getByRole("button", {
      name: /Add one\s+GENERAL ADMISSION/i,
    });
    for (let count = 0; count < 20; count++) fireEvent.click(add);
    expect(add).toBeDisabled();
    expect(
      parseTicketCart(currentSelection("Get Ticket").get("cart") ?? ""),
    ).toEqual([{ ticketTypeId: generalId, quantity: 20 }]);
  });

  test("distinguishes an unavailable response from free registration and preserves host access", () => {
    const { rerender } = render(
      <RegistrationCard event={event} user={null} availability={null} />,
    );
    expect(
      screen.getByRole("button", { name: "Availability Unavailable" }),
    ).toBeDisabled();
    rerender(
      <RegistrationCard
        event={event}
        user={null}
        isAssociated
        availability={null}
      />,
    );
    expect(screen.getByRole("link", { name: "Manage Event" })).toHaveAttribute(
      "href",
      "/edit/event-id/overview",
    );
  });
});
