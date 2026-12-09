import "@/happydom";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { testRouterState } from "@/testing-library";
import type { EventRegistration } from "@/types/registration";
import EventInfoPage from "../page";
import {
  event,
  order,
  pinInfoApi,
  registration,
  ticket,
  unpinInfoApi,
  viewer,
} from "./fixtures";

let loadRegistration: (eventId: string) => Promise<EventRegistration>;
let calls: string[] = [];

function httpError(status: number, message: string) {
  return new AxiosError("failed", String(status), undefined, undefined, {
    status,
    data: { error: message },
  } as AxiosResponse);
}

function setLoader(overrides: {
  user?: typeof viewer | null;
  isAssociated?: boolean;
}) {
  testRouterState.loaderData = {
    event: { ...event, isAssociated: overrides.isAssociated ?? false },
    user: overrides.user === undefined ? viewer : overrides.user,
  };
}

beforeAll(() =>
  pinInfoApi((eventId) => {
    calls.push(eventId);
    return loadRegistration(eventId);
  }),
);
afterAll(unpinInfoApi);

beforeEach(() => {
  calls = [];
  loadRegistration = async () => registration();
  setLoader({});
});

afterEach(() => {
  testRouterState.loaderData = {};
});

describe("EventInfoPage", () => {
  test("signed out: shows the event, a sign-in prompt, and makes no request", () => {
    setLoader({ user: null });
    render(<EventInfoPage />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Guest Flow Summit" }),
    ).toBeInTheDocument();
    const prompt = screen.getByTestId("info-state-signin");
    expect(
      within(prompt).getByRole("link", { name: "Sign in" }),
    ).toHaveAttribute(
      "href",
      `/signin?redirect=${encodeURIComponent("/guest-flow-summit/info")}`,
    );
    expect(calls).toEqual([]);
  });

  test("shows the schedule in the event's timezone", () => {
    setLoader({ user: null });
    render(<EventInfoPage />);
    // 10:00 UTC is 3:30 PM in Asia/Kolkata.
    expect(screen.getByText(/3:30 PM - 11:30 PM/)).toBeInTheDocument();
  });

  test("shows a skeleton while the registration loads", () => {
    loadRegistration = () => new Promise(() => {});
    render(<EventInfoPage />);
    expect(screen.getByTestId("info-skeleton")).toBeInTheDocument();
    expect(calls).toEqual(["evt-1"]);
  });

  test("not registered: points back to the event page", async () => {
    loadRegistration = async () => {
      throw httpError(404, "You are not registered for this event.");
    };
    render(<EventInfoPage />);
    const state = await screen.findByTestId("info-state-not-registered");
    expect(
      within(state).getByRole("link", { name: "View event" }),
    ).toHaveAttribute("href", "/guest-flow-summit");
  });

  test("a host with no registration gets a Manage Event link instead", async () => {
    setLoader({ isAssociated: true });
    loadRegistration = async () => {
      throw httpError(404, "You are not registered for this event.");
    };
    render(<EventInfoPage />);
    const state = await screen.findByTestId("info-state-host");
    expect(
      within(state).getByRole("link", { name: "Manage Event" }),
    ).toHaveAttribute("href", "/edit/evt-1/overview");
    expect(screen.queryByTestId("info-state-not-registered")).toBeNull();
  });

  test("an expired login falls back to the sign-in prompt", async () => {
    loadRegistration = async () => {
      throw httpError(401, "Unauthorized");
    };
    render(<EventInfoPage />);
    expect(await screen.findByTestId("info-state-signin")).toBeInTheDocument();
  });

  test("a server failure shows an error and recovers on retry", async () => {
    let attempt = 0;
    loadRegistration = async () => {
      attempt += 1;
      if (attempt === 1) throw httpError(500, "Internal Server Error");
      return registration();
    };
    render(<EventInfoPage />);
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("Internal Server Error"),
    ).toBeInTheDocument();
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("registration-status")).toHaveAttribute(
      "data-status",
      "confirmed",
    );
    expect(calls).toHaveLength(2);
  });

  test("confirmed: shows status, venue, tickets and the receipt", async () => {
    render(<EventInfoPage />);
    expect(await screen.findByText("You're in")).toBeInTheDocument();
    expect(screen.getByText("Hall A")).toBeInTheDocument();
    expect(screen.getByText("1 MG Road")).toBeInTheDocument();
    expect(screen.getByTestId("map-link")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Your ticket" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("ticket-card")).toBeInTheDocument();
    expect(screen.getByTestId("order-receipt")).toBeInTheDocument();
    expect(
      screen.getByTestId("add-to-google-calendar-btn"),
    ).toBeInTheDocument();
  });

  test("pending approval: not an entry pass, no pass link, venue withheld", async () => {
    loadRegistration = async () =>
      registration({
        status: "pending_approval",
        location: {
          type: "offline",
          details: {
            name: null,
            address: null,
            city: "Kochi",
            state: "Kerala",
            country: null,
            link: null,
            placeId: null,
            lat: null,
            lng: null,
          },
        },
        tickets: [ticket({ status: "pending_approval" })],
        orders: [order({ registrationStatus: "pending_approval" })],
      });
    render(<EventInfoPage />);
    expect(await screen.findByText("Awaiting approval")).toBeInTheDocument();
    expect(screen.getByText(/This is not an entry pass/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "View pass" })).toBeNull();
    expect(screen.getByText("Venue shared once confirmed")).toBeInTheDocument();
    expect(screen.queryByText("1 MG Road")).toBeNull();
    expect(screen.queryByTestId("map-link")).toBeNull();
  });

  test("an online event shows a join link once confirmed", async () => {
    loadRegistration = async () =>
      registration({
        location: {
          type: "online",
          details: {
            name: null,
            address: null,
            city: null,
            state: null,
            country: null,
            link: "https://meet.example.com/abc",
            placeId: null,
            lat: null,
            lng: null,
          },
        },
      });
    render(<EventInfoPage />);
    const join = await screen.findByTestId("join-online-link");
    expect(join).toHaveAttribute("href", "https://meet.example.com/abc");
    expect(screen.getByText("Online event")).toBeInTheDocument();
  });

  test("links back to the event page", () => {
    setLoader({ user: null });
    render(<EventInfoPage />);
    expect(screen.getByTestId("back-to-event")).toHaveAttribute(
      "href",
      "/guest-flow-summit",
    );
  });

  test("sanitizes the event description", () => {
    setLoader({ user: null });
    testRouterState.loaderData = {
      event: {
        ...event,
        description: '<p>Hello</p><script>alert("x")</script>',
      },
      user: null,
    };
    const { container } = render(<EventInfoPage />);
    expect(screen.getByText("Hello")).toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
  });
});
