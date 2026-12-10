import "@/happydom";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
} from "bun:test";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { generateBrandTheme } from "@/lib/color";
import RegistrationCard from "..";
import {
  availability,
  event,
  freeTier,
  installApi,
  pinApiModules,
  proTier,
  unpinApiModules,
  verifiedUser,
  workshopTier,
} from "../../RegistrationModal/__tests__/fixtures";

let api: ReturnType<typeof installApi> | null = null;

beforeAll(pinApiModules);
afterAll(unpinApiModules);

afterEach(() => {
  api?.restore();
  api = null;
});

describe("RegistrationCard", () => {
  test("applies brand variables and font family from event.theme on the root wrapper", () => {
    api = installApi();
    const color = "#2563eb";
    const fontFamily = "'Poppins', sans-serif";
    const { container } = render(
      <RegistrationCard
        event={{ ...event, theme: { ...event.theme, color, fontFamily } }}
        user={null}
        availability={availability([])}
      />,
    );
    const root = container.querySelector("section");
    expect(root).not.toBeNull();
    const brand = generateBrandTheme(color);
    expect(root!.style.getPropertyValue("--brand-bg-color")).toBe(
      brand["--brand-bg-color"],
    );
    expect(root!.style.getPropertyValue("--brand-80-translucent")).toBe(
      brand["--brand-80-translucent"],
    );
    expect(root!.style.fontFamily).toContain("Poppins");
  });

  test("shows a disabled No active tickets state when nothing is on sale", () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([])}
      />,
    );
    expect(screen.getByText(/no tickets on sale/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "No active tickets" }),
    ).toBeDisabled();
  });

  test("shows one paid ticket as a plain price with a Get Ticket button and no radio list", () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([workshopTier])}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Get Tickets" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/get your ticket below/i)).toBeInTheDocument();
    expect(screen.getByText("Workshop")).toBeInTheDocument();
    expect(screen.getByText("₹200.00")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByRole("button", { name: "Get Ticket" })).toBeEnabled();
  });

  test("shows a lone free ticket as plain Registration copy without a price block", () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Registration" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/register below/i)).toBeInTheDocument();
    expect(screen.queryByText("Free")).toBeNull();
    expect(screen.getByRole("button", { name: "Register" })).toBeEnabled();
  });

  test("shows low capacity and approval with Request to Join", () => {
    api = installApi();
    render(
      <RegistrationCard
        event={{ ...event, requireApproval: true }}
        user={null}
        availability={availability([freeTier], 1)}
      />,
    );
    expect(screen.getByText("1 Spot Remaining")).toBeInTheDocument();
    expect(screen.getByText("Approval Required")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Request to Join" }),
    ).toBeEnabled();
  });

  test("uses Get Ticket for a paid ticket even when the event needs approval", () => {
    api = installApi();
    render(
      <RegistrationCard
        event={{ ...event, requireApproval: true }}
        user={null}
        availability={availability([workshopTier])}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Get Ticket" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Approval Required")).toBeNull();
  });

  test("allows keyboard selection among radio cards and skips tiers outside their sale window", async () => {
    api = installApi();
    const future = {
      ...workshopTier,
      id: "future",
      name: "Future",
      salesStart: "2098-01-01T00:00:00Z",
    };
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([future, freeTier, workshopTier])}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Get Tickets" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Get Ticket" })).toBeEnabled();
    const one = screen.getByRole("radio", { name: /General Admission/i });
    const two = screen.getByRole("radio", { name: /Workshop/i });
    expect(screen.getByRole("radio", { name: /Future/i })).toBeDisabled();
    expect(one).toBeChecked();
    act(() => one.focus());
    fireEvent.keyDown(one, { key: "ArrowDown" });
    await waitFor(() => expect(two.getAttribute("aria-checked")).toBe("true"));
  });

  test("selects exactly one ticket at a time and has no quantity steppers", () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([workshopTier, proTier], 2)}
      />,
    );
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(2);
    expect(radios[0]).toBeChecked();
    fireEvent.click(radios[1]!);
    expect(radios[0]).not.toBeChecked();
    expect(radios[1]).toBeChecked();
    expect(
      screen.queryByRole("button", {
        name: /Add one|Remove one|increase|decrease/i,
      }),
    ).toBeNull();
  });

  test("preselects the ticket from the t search parameter", () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([workshopTier, proTier])}
        initialSelection={{ t: proTier.id }}
      />,
    );
    expect(screen.getByRole("radio", { name: /Pro Pass/ })).toBeChecked();
  });

  test("shows sold-out rows, ignores hidden tiers and disables the action when everything is gone", () => {
    api = installApi();
    const { rerender } = render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([
          freeTier,
          { ...workshopTier, remaining: 0 },
          { ...proTier, id: "hidden", name: "Hidden", isHidden: true },
        ])}
      />,
    );
    expect(screen.queryByText("Hidden")).toBeNull();
    expect(screen.queryByText("Workshop")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByRole("button", { name: "Register" })).toBeEnabled();
    rerender(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([{ ...workshopTier, remaining: 0 }])}
      />,
    );
    expect(screen.getByRole("button", { name: "Sold Out" })).toBeDisabled();
  });

  test("shows closed and not-started registration without a Register action", () => {
    api = installApi();
    const { rerender } = render(
      <RegistrationCard
        event={{ ...event, registrationEnd: "2020-01-01T00:00:00.000Z" }}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Registration Closed" }),
    ).toBeDisabled();
    rerender(
      <RegistrationCard
        event={{ ...event, registrationStart: "2098-01-01T00:00:00.000Z" }}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Registration Not Started" }),
    ).toBeDisabled();
  });

  test("distinguishes an unavailable response and preserves host access with a draft notice", () => {
    api = installApi();
    const { rerender } = render(
      <RegistrationCard event={event} user={null} availability={null} />,
    );
    expect(
      screen.getByRole("button", { name: "Availability Unavailable" }),
    ).toBeDisabled();
    rerender(
      <RegistrationCard
        event={{ ...event, status: "draft" }}
        user={null}
        isAssociated
        availability={null}
      />,
    );
    expect(screen.getByRole("link", { name: "Manage Event" })).toHaveAttribute(
      "href",
      "/edit/evt-1/overview",
    );
    expect(screen.getByText("Draft Event")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("shows a signed-in registrant their confirmed status with a View Registration link only", async () => {
    api = installApi({
      order: {
        id: "ord-9",
        status: "completed",
        totalAmount: "0.00",
        ticketId: "tkt-9",
        ticketTypeName: "General Admission",
      },
    });
    render(
      <RegistrationCard
        event={event}
        user={verifiedUser}
        availability={availability([freeTier])}
      />,
    );
    expect(await screen.findByText("Confirmed")).toBeInTheDocument();
    // The pass is reached from the registration page, not from this card.
    expect(screen.queryByRole("link", { name: "View Entry Pass" })).toBeNull();
    expect(
      screen.getByRole("link", { name: "View Registration" }),
    ).toHaveAttribute("href", `/${event.slug}/info`);
    expect(screen.queryByRole("button", { name: "Register" })).toBeNull();
  });

  test("shows Pending Approval without a pass link", async () => {
    api = installApi({
      order: {
        id: "ord-9",
        status: "pending_approval",
        totalAmount: "0.00",
        ticketId: null,
        ticketTypeName: "General Admission",
      },
    });
    render(
      <RegistrationCard
        event={{ ...event, requireApproval: true }}
        user={verifiedUser}
        availability={availability([freeTier])}
      />,
    );
    expect(await screen.findByText("Pending Approval")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "View Entry Pass" })).toBeNull();
    expect(
      screen.getByRole("link", { name: "View Registration" }),
    ).toHaveAttribute("href", `/${event.slug}/info`);
  });
  test("shows a description and an N Left pill on ticket rows only when stock is low", () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([
          { ...freeTier, remaining: 1, description: "its fun" },
          { ...workshopTier, remaining: 40 },
        ])}
      />,
    );
    expect(screen.getByText("1 Left")).toBeInTheDocument();
    expect(screen.getByText("its fun")).toBeInTheDocument();
    expect(screen.queryByText("40 Left")).toBeNull();
  });
  test("shows the signed-in user's name and email above the Register button", async () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={verifiedUser}
        availability={availability([freeTier])}
      />,
    );
    expect(
      await screen.findByRole("button", { name: "Register" }),
    ).toBeEnabled();
    expect(screen.getByText(verifiedUser.name)).toBeInTheDocument();
    expect(screen.getByText(verifiedUser.email)).toBeInTheDocument();
  });

  test("shows a skeleton while a signed-in registrant's order loads, then the card", async () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={verifiedUser}
        availability={availability([freeTier])}
      />,
    );
    const skeleton = screen.getByTestId("registration-card-skeleton");
    expect(skeleton).toHaveAttribute("aria-busy", "true");
    expect(skeleton).toHaveAccessibleName("Loading your registration");
    // Nothing actionable, and no "Register" that would flip to "Confirmed".
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();

    expect(
      await screen.findByRole("button", { name: "Register" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("registration-card-skeleton")).toBeNull();
  });

  test("a registrant goes from the skeleton straight to Confirmed", async () => {
    api = installApi({
      order: {
        id: "ord-9",
        status: "completed",
        totalAmount: "0.00",
        ticketId: "tkt-9",
        ticketTypeName: "General Admission",
      },
    });
    render(
      <RegistrationCard
        event={event}
        user={verifiedUser}
        availability={availability([freeTier])}
      />,
    );
    expect(
      screen.getByTestId("registration-card-skeleton"),
    ).toBeInTheDocument();
    expect(await screen.findByText("Confirmed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Register" })).toBeNull();
  });

  test("guests and hosts never wait behind a skeleton", () => {
    api = installApi();
    const { unmount } = render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    expect(screen.queryByTestId("registration-card-skeleton")).toBeNull();
    expect(screen.getByRole("button", { name: "Register" })).toBeEnabled();
    unmount();

    render(
      <RegistrationCard
        event={event}
        user={verifiedUser}
        isAssociated
        availability={availability([freeTier])}
      />,
    );
    expect(screen.queryByTestId("registration-card-skeleton")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Manage Event" }),
    ).toBeInTheDocument();
  });
  test("hides the user row for guests", () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    expect(screen.queryByText(verifiedUser.email)).toBeNull();
  });
});
