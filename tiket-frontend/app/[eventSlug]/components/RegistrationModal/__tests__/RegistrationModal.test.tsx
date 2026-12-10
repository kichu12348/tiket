import "@/happydom";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  mock,
  test,
} from "bun:test";
import { AxiosError } from "axios";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { testRouterState } from "@/testing-library";
import { API_ENDPOINTS, ORDER_TOKEN_HEADER } from "@/constants/config";
import {
  getRegistrationMarkerKey,
  writeRegistrationMarker,
} from "@/lib/registrationMarker";
import { generateBrandTheme } from "@/lib/color";
import { getFormDraftKey } from "@/lib/formDraft";
import type { FormField } from "@/types/form";
import RegistrationCard from "../../RegistrationCard";
import {
  availability,
  baseFields,
  buildQuote,
  emailField,
  event,
  formField,
  freeTier,
  installApi,
  nameField,
  pinApiModules,
  proTier,
  unpinApiModules,
  verifiedUser,
  workshopTier,
} from "./fixtures";

let api: ReturnType<typeof installApi> | null = null;

beforeAll(pinApiModules);
afterAll(unpinApiModules);
beforeEach(() => {
  testRouterState.navigate.mockClear();
});

afterEach(() => {
  api?.restore();
  api = null;
  document.body.style.overflow = "";
  localStorage.clear();
});

async function openModal(
  label: RegExp | string = /^(Register|Get Ticket|Request to Join)$/,
) {
  // A signed-in card shows a skeleton until their order lookup answers.
  fireEvent.click(await screen.findByRole("button", { name: label }));
  return screen.findByRole("dialog");
}

async function fillGuestDetails(dialog: HTMLElement) {
  fireEvent.change(await within(dialog).findByLabelText(/Full Name/), {
    target: { value: "Priya Sharma" },
  });
  fireEvent.change(within(dialog).getByLabelText(/Email Address/), {
    target: { value: "priya@example.com" },
  });
}

function badRequest(message: string, status = 400) {
  return new AxiosError(
    "Request failed",
    "ERR_BAD_REQUEST",
    undefined,
    undefined,
    {
      status,
      data: { error: message },
    } as never,
  );
}

describe("RegistrationCard opens the registration portal", () => {
  test("renders the modal under document.body with brand variables and never navigates to /form", async () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    expect(
      screen
        .queryAllByRole("link")
        .filter((link) => link.getAttribute("href")?.includes("/form")),
    ).toHaveLength(0);
    expect(screen.queryByRole("dialog")).toBeNull();

    const dialog = await openModal();
    await within(dialog).findByLabelText(/Full Name/);

    const root = screen.getByTestId("registration-modal-root");
    expect(root.parentElement).toBe(document.body);
    expect(dialog.closest("[data-testid='registration-modal-root']")).toBe(
      root,
    );
    const brand = generateBrandTheme(event.theme.color);
    expect(root.style.getPropertyValue("--brand-bg-color")).toBe(
      brand["--brand-bg-color"],
    );
    expect(root.style.getPropertyValue("--brand-active-bg-color")).toBe(
      brand["--brand-active-bg-color"],
    );
    expect(root.style.fontFamily).toContain("Poppins");
    expect(testRouterState.navigate).not.toHaveBeenCalled();
    expect(api.getSpy).toHaveBeenCalledWith(
      API_ENDPOINTS.FORMS.GET_ALL(event.id),
    );
  });

  test("shows a skeleton while the form fields load", async () => {
    api = installApi();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    api.getSpy.mockImplementation(async (url: string) => {
      if (url === API_ENDPOINTS.FORMS.GET_ALL(event.id)) {
        await gate;
        return { data: baseFields } as never;
      }
      return { data: { hasActiveOrder: false, order: null } } as never;
    });
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal();
    expect(within(dialog).getByLabelText("Loading form")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Full Name/)).toBeNull();
    release();
    await within(dialog).findByLabelText(/Full Name/);
    expect(within(dialog).queryByLabelText("Loading form")).toBeNull();
  });

  test("fetches form fields once and reuses them when the modal reopens", async () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    const formCalls = () =>
      api!.getSpy.mock.calls.filter(
        ([url]) => url === API_ENDPOINTS.FORMS.GET_ALL(event.id),
      ).length;
    expect(formCalls()).toBe(0);
    const dialog = await openModal();
    await within(dialog).findByLabelText(/Full Name/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await openModal();
    await screen.findByLabelText(/Full Name/);
    expect(formCalls()).toBe(1);
  });

  test("locks body scroll and closes on Escape, backdrop click and the close button", async () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    await openModal();
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body.style.overflow).toBe("");

    await openModal();
    fireEvent.click(screen.getByTestId("registration-modal-root"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const dialog = await openModal();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("opens preselected to the ticket chosen on the card", async () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([workshopTier, proTier])}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: /Pro Pass/ }));
    const dialog = await openModal();
    expect(
      within(dialog).getByRole("button", { name: /Ticket.*Pro Pass/ }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(api!.postSpy).toHaveBeenCalledWith(
        API_ENDPOINTS.ORDERS.QUOTE,
        expect.objectContaining({ ticketTypeId: proTier.id }),
      ),
    );
  });
});

describe("ticket switcher in the summary panel", () => {
  test("a single-ticket event shows no switcher on the card or in the summary", async () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([workshopTier])}
      />,
    );
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByText("Workshop")).toBeInTheDocument();
    expect(screen.getByText("₹200.00")).toBeInTheDocument();

    const dialog = await openModal();
    expect(within(dialog).getByText("Ticket")).toBeInTheDocument();
    expect(within(dialog).getByText("Workshop")).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: /^Ticket/ }),
    ).toBeNull();
    expect(within(dialog).queryByRole("radiogroup")).toBeNull();
    expect(
      await within(dialog).findByRole("button", { name: "Pay ₹200.00" }),
    ).toBeEnabled();
  });

  test("switching tickets requests a new server quote and updates the total", async () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([workshopTier, proTier])}
      />,
    );
    const dialog = await openModal();
    expect(
      await within(dialog).findByRole("button", { name: "Pay ₹200.00" }),
    ).toBeEnabled();
    expect(api.postSpy).toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.QUOTE,
      expect.objectContaining({
        eventId: event.id,
        ticketTypeId: workshopTier.id,
      }),
    );

    fireEvent.click(
      within(dialog).getByRole("button", { name: /Ticket.*Workshop/ }),
    );
    expect(within(dialog).getByRole("radiogroup")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("radio", { name: /Pro Pass/ }));

    expect(
      await within(dialog).findByRole("button", { name: "Pay ₹500.00" }),
    ).toBeEnabled();
    expect(api.postSpy).toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.QUOTE,
      expect.objectContaining({ ticketTypeId: proTier.id }),
    );
    expect(within(dialog).queryByRole("radiogroup")).toBeNull();
    expect(screen.getByRole("radio", { name: /Pro Pass/ })).toBeChecked();
  });

  test("never re-quotes while the visitor types in the form", async () => {
    api = installApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([workshopTier])}
      />,
    );
    const dialog = await openModal();
    await within(dialog).findByRole("button", { name: "Pay ₹200.00" });
    const quotes = () =>
      api!.postSpy.mock.calls.filter(
        ([url]) => url === API_ENDPOINTS.ORDERS.QUOTE,
      ).length;
    const before = quotes();
    fireEvent.change(within(dialog).getByLabelText(/Full Name/), {
      target: { value: "P" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Full Name/), {
      target: { value: "Priya" },
    });
    expect(quotes()).toBe(before);
  });
});

describe("coupons", () => {
  function couponApi() {
    return installApi({
      tiers: [workshopTier],
      quote: (payload) => {
        if (payload.code === "SAVE50") {
          return buildQuote(workshopTier, {
            code: "SAVE50",
            discountPaise: 5000,
          });
        }
        if (payload.code === "EXPIRED") throw badRequest("Coupon has expired");
        return buildQuote(workshopTier);
      },
    });
  }

  test("the Add a coupon trigger stays visible and toggles the coupon field", async () => {
    api = couponApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([workshopTier], null, true)}
      />,
    );
    const dialog = await openModal();
    await within(dialog).findByText("Subtotal");
    const trigger = within(dialog).getByRole("button", {
      name: "Add a coupon",
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(within(dialog).getByLabelText("Coupon code")).toBeInTheDocument();
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await waitFor(() =>
      expect(within(dialog).queryByLabelText("Coupon code")).toBeNull(),
    );
  });
  test("Add a coupon reveals the input and applies the server discount", async () => {
    api = couponApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([workshopTier], null, true)}
      />,
    );
    const dialog = await openModal();
    await within(dialog).findByText("Subtotal");
    expect(within(dialog).queryByLabelText("Coupon code")).toBeNull();

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Add a coupon" }),
    );
    fireEvent.change(within(dialog).getByLabelText("Coupon code"), {
      target: { value: "SAVE50" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));

    expect(await within(dialog).findByText("-₹50.00")).toBeInTheDocument();
    expect(within(dialog).getByText("Discount (SAVE50)")).toBeInTheDocument();
    expect(
      await within(dialog).findByRole("button", { name: "Pay ₹150.00" }),
    ).toBeEnabled();
    expect(api.postSpy).toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.QUOTE,
      expect.objectContaining({
        code: "SAVE50",
        ticketTypeId: workshopTier.id,
      }),
    );
    expect(
      within(dialog).queryByRole("button", { name: "Add a coupon" }),
    ).toBeNull();

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Remove coupon" }),
    );
    expect(
      await within(dialog).findByRole("button", { name: "Pay ₹200.00" }),
    ).toBeEnabled();
    expect(
      within(dialog).getByRole("button", { name: "Add a coupon" }),
    ).toBeInTheDocument();
  });

  test("shows the exact backend error for a rejected coupon", async () => {
    api = couponApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([workshopTier], null, true)}
      />,
    );
    const dialog = await openModal();
    await within(dialog).findByText("Subtotal");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Add a coupon" }),
    );
    fireEvent.change(within(dialog).getByLabelText("Coupon code"), {
      target: { value: "EXPIRED" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));

    expect(
      await within(dialog).findByText("Coupon has expired"),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Discount/)).toBeNull();
    expect(within(dialog).getByLabelText("Coupon code")).toBeInTheDocument();
  });

  test("hides the coupon trigger when the event has no usable coupons", async () => {
    api = couponApi();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([workshopTier])}
      />,
    );
    const dialog = await openModal();
    await within(dialog).findByText("Subtotal");
    expect(
      within(dialog).queryByRole("button", { name: "Add a coupon" }),
    ).toBeNull();
    expect(within(dialog).queryByLabelText("Coupon code")).toBeNull();
  });
  test("free tickets show no pricing or coupon area", async () => {
    api = installApi({ tiers: [freeTier] });
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal();
    await within(dialog).findByLabelText(/Full Name/);
    expect(within(dialog).queryByText("Subtotal")).toBeNull();
    expect(
      within(dialog).queryByRole("button", { name: "Add a coupon" }),
    ).toBeNull();
    expect(api.postSpy).not.toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.QUOTE,
      expect.anything(),
    );
  });
});

describe("guest registration without a login", () => {
  test("checks the email, registers the guest, says thank you and leaves a sign-in link", async () => {
    api = installApi({ tiers: [freeTier] });
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal();
    await fillGuestDetails(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Register" }));

    expect(
      await within(dialog).findByText("Thank you for registering!"),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "priya@example.com",
    );
    expect(api.postSpy).toHaveBeenCalledWith(API_ENDPOINTS.ORDERS.CHECK_EMAIL, {
      eventId: event.id,
      email: "priya@example.com",
    });
    expect(api.postSpy).toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.CREATE,
      {
        eventId: event.id,
        ticketTypeId: freeTier.id,
        formResponses: [
          { fieldId: "field-name", responseValue: "Priya Sharma" },
          { fieldId: "field-email", responseValue: "priya@example.com" },
        ],
        code: undefined,
        guest: { name: "Priya Sharma", email: "priya@example.com" },
      },
      expect.objectContaining({
        headers: expect.objectContaining({
          "Idempotency-Key": expect.any(String),
        }),
      }),
    );
    // Their ticket sits behind sign in, so the modal offers no pass link.
    expect(
      within(dialog).queryByRole("link", { name: "View Entry Pass" }),
    ).toBeNull();
    // The status lookup that follows uses the order token, not a login.
    expect(api.getSpy).toHaveBeenCalledWith(API_ENDPOINTS.ORDERS.GET("ord-1"), {
      headers: { [ORDER_TOKEN_HEADER]: "tok-guest" },
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const signIn = screen.getByRole("link", {
      name: "Sign in to view your ticket",
    });
    expect(signIn.getAttribute("href")).toContain("/signin");
    expect(screen.queryByRole("button", { name: "Register" })).toBeNull();
    expect(
      JSON.parse(
        localStorage.getItem(getRegistrationMarkerKey(event.id)) ?? "",
      ),
    ).toMatchObject({
      id: "ord-1",
      status: "completed",
      ticketId: "tkt-1",
    });
  });

  test("closes the modal by itself after the thank-you", async () => {
    api = installApi({ tiers: [freeTier] });
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal();
    await fillGuestDetails(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Register" }));
    await within(dialog).findByText("Thank you for registering!");
    // A fixed wait inside act: waitFor is slow at noticing removals here.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 3800));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Sign in to view your ticket" }),
    ).toBeInTheDocument();
  }, 10000);

  test("shows the server's reason on the email field and does not register", async () => {
    api = installApi({
      tiers: [freeTier],
      checkEmail: () => {
        throw badRequest(
          "You're already registered with this email. Sign in to view your ticket.",
          409,
        );
      },
    });
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal();
    await fillGuestDetails(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Register" }));

    expect(
      await within(dialog).findByText(
        "You're already registered with this email. Sign in to view your ticket.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Email Address/)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(api.postSpy).not.toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.CREATE,
      expect.anything(),
      expect.anything(),
    );
    // Fixing the email clears the error.
    fireEvent.change(within(dialog).getByLabelText(/Email Address/), {
      target: { value: "other@example.com" },
    });
    expect(within(dialog).getByLabelText(/Email Address/)).not.toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  test("shows checkout's own refusal and stays on the form", async () => {
    api = installApi({
      tiers: [freeTier],
      createOrder: () => {
        throw badRequest("You are already registered for this event.", 409);
      },
    });
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal();
    await fillGuestDetails(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Register" }));

    expect(
      await within(dialog).findByText(
        "You are already registered for this event.",
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Register" }),
    ).toBeEnabled();
  });

  test("remembers a past guest registration in this browser", async () => {
    writeRegistrationMarker(event.id, {
      id: "ord-1",
      status: "completed",
      totalAmount: "0.00",
      ticketId: "tkt-1",
      ticketTypeName: "General Admission",
    });
    api = installApi({ tiers: [freeTier] });
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    const signIn = await screen.findByRole("link", {
      name: "Sign in to view your ticket",
    });
    // After signing in they land on their registration page.
    expect(signIn).toHaveAttribute(
      "href",
      `/signin?redirect=${encodeURIComponent(`/${event.slug}/info`)}`,
    );
    expect(screen.queryByRole("button", { name: "Register" })).toBeNull();
    // A guest with no order token never asks the server for an order.
    expect(api.getSpy).not.toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.GET(event.id),
      expect.anything(),
    );
  });
});
describe("signed-in registration", () => {
  test("prefills name and email and registers without an email check", async () => {
    api = installApi({ tiers: [freeTier] });
    render(
      <RegistrationCard
        event={event}
        user={verifiedUser}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal();
    expect(await within(dialog).findByLabelText(/Full Name/)).toHaveValue(
      "Priya Sharma",
    );
    expect(within(dialog).getByLabelText(/Email Address/)).toHaveValue(
      "priya@example.com",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Register" }));

    expect(
      await within(dialog).findByText("Registration Confirmed"),
    ).toBeInTheDocument();
    expect(api.postSpy).not.toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.CHECK_EMAIL,
      expect.anything(),
    );
  });

  test("approval events label the CTA Request to Join and end in Pending Approval", async () => {
    api = installApi({
      tiers: [freeTier],
      createOrder: () => ({
        order: {
          id: "ord-1",
          eventId: event.id,
          status: "pending_approval",
          totalAmount: "0.00",
        },
        ticketId: null,
        razorpayOrder: null,
      }),
    });
    api.getSpy.mockImplementation(async (url: string) => {
      if (url === API_ENDPOINTS.FORMS.GET_ALL(event.id)) {
        return { data: baseFields } as never;
      }
      if (url === API_ENDPOINTS.ORDERS.GET("ord-1")) {
        return {
          data: {
            hasActiveOrder: true,
            order: {
              id: "ord-1",
              status: "pending_approval",
              totalAmount: "0.00",
              ticketId: null,
              ticketTypeName: "General Admission",
            },
          },
        } as never;
      }
      return { data: { hasActiveOrder: false, order: null } } as never;
    });
    render(
      <RegistrationCard
        event={{ ...event, requireApproval: true }}
        user={verifiedUser}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal("Request to Join");
    expect(
      await within(dialog).findByText("Pending organizer approval"),
    ).toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Request to Join" }),
    );

    expect(
      await within(dialog).findByText("Pending Approval"),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("link", { name: "View Entry Pass" }),
    ).toBeNull();
  });
});

describe("saved form answers", () => {
  const draftKey = getFormDraftKey(event.id);
  test("saves answers to local storage after a pause, and restores them next time", async () => {
    api = installApi({ tiers: [freeTier] });
    const first = render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal();
    fireEvent.change(await within(dialog).findByLabelText(/Full Name/), {
      target: { value: "Asha" },
    });
    expect(localStorage.getItem(draftKey)).toBeNull();
    await waitFor(() => expect(localStorage.getItem(draftKey)).not.toBeNull());
    expect(JSON.parse(localStorage.getItem(draftKey) ?? "")).toEqual({
      [nameField.id]: "Asha",
    });
    fireEvent.change(within(dialog).getByLabelText(/Email Address/), {
      target: { value: "asha@example.com" },
    });
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem(draftKey) ?? "")).toEqual({
        [nameField.id]: "Asha",
        [emailField.id]: "asha@example.com",
      }),
    );
    first.unmount();
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    const reopened = await openModal();
    expect(await within(reopened).findByLabelText(/Full Name/)).toHaveValue(
      "Asha",
    );
    expect(within(reopened).getByLabelText(/Email Address/)).toHaveValue(
      "asha@example.com",
    );
  });
  test("a successful registration removes the saved answers", async () => {
    api = installApi({ tiers: [freeTier] });
    render(
      <RegistrationCard
        event={event}
        user={verifiedUser}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal();
    fireEvent.change(await within(dialog).findByLabelText(/Full Name/), {
      target: { value: "Priya S" },
    });
    await waitFor(() => expect(localStorage.getItem(draftKey)).not.toBeNull());
    fireEvent.click(within(dialog).getByRole("button", { name: "Register" }));
    expect(
      await within(dialog).findByText("Registration Confirmed"),
    ).toBeInTheDocument();
    expect(localStorage.getItem(draftKey)).toBeNull();
  });
});
describe("dynamic form fields", () => {
  const experience: FormField = formField({
    id: "field-experience",
    name: "experience",
    label: "Workshop Experience",
    conditions: {
      match: "all",
      thenAction: "require",
      elseAction: "hide",
      rules: [
        {
          sourceType: "ticketType",
          sourceId: "ticketTypeId",
          operator: "equals",
          value: workshopTier.id,
        },
      ],
    },
    sortOrder: 2,
  });

  test("shows a tier-specific question only for its ticket and enforces it", async () => {
    api = installApi({ formFields: [...baseFields, experience] });
    render(
      <RegistrationCard
        event={event}
        user={verifiedUser}
        availability={availability([workshopTier, proTier])}
      />,
    );
    const dialog = await openModal();
    expect(
      await within(dialog).findByLabelText(/Workshop Experience/),
    ).toBeInTheDocument();

    const pay = await within(dialog).findByRole("button", {
      name: "Pay ₹200.00",
    });
    await waitFor(() => expect(pay).toBeEnabled());
    fireEvent.click(pay);
    expect(
      await within(dialog).findAllByText(/Workshop Experience is required/),
    ).not.toHaveLength(0);
    expect(api.postSpy).not.toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.CREATE,
      expect.anything(),
      expect.anything(),
    );

    fireEvent.click(
      within(dialog).getByRole("button", { name: /Ticket.*Workshop/ }),
    );
    fireEvent.click(within(dialog).getByRole("radio", { name: /Pro Pass/ }));
    await waitFor(() =>
      expect(within(dialog).queryByLabelText(/Workshop Experience/)).toBeNull(),
    );
  });

  test("clears a field's error when it is edited, then centers the first failing field on the next submit", async () => {
    const scrollSpy = mock(() => {});
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollSpy;
    try {
      api = installApi({ formFields: [...baseFields, experience] });
      render(
        <RegistrationCard
          event={event}
          user={verifiedUser}
          availability={availability([workshopTier, proTier])}
        />,
      );
      const dialog = await openModal();
      const input = await within(dialog).findByLabelText(/Workshop Experience/);
      const pay = await within(dialog).findByRole("button", {
        name: "Pay ₹200.00",
      });
      await waitFor(() => expect(pay).toBeEnabled());
      expect(input).not.toHaveAttribute("aria-invalid", "true");
      fireEvent.click(pay);
      await waitFor(() =>
        expect(input).toHaveAttribute("aria-invalid", "true"),
      );
      expect(scrollSpy).toHaveBeenCalledTimes(1);
      expect(scrollSpy).toHaveBeenCalledWith({
        behavior: "smooth",
        block: "center",
      });
      const group = dialog.querySelector('[data-field-id="field-experience"]');
      expect(scrollSpy.mock.contexts[0]).toBe(group);
      fireEvent.change(input, { target: { value: "Beginner" } });
      await waitFor(() =>
        expect(input).not.toHaveAttribute("aria-invalid", "true"),
      );
      fireEvent.change(input, { target: { value: "" } });
      expect(input).not.toHaveAttribute("aria-invalid", "true");
      fireEvent.click(pay);
      await waitFor(() =>
        expect(input).toHaveAttribute("aria-invalid", "true"),
      );
      expect(scrollSpy).toHaveBeenCalledTimes(2);
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });
  test("validates a field when it loses focus, and only that field", async () => {
    api = installApi({ formFields: [...baseFields, experience] });
    render(
      <RegistrationCard
        event={event}
        user={verifiedUser}
        availability={availability([workshopTier])}
      />,
    );
    const dialog = await openModal();
    const input = await within(dialog).findByLabelText(/Workshop Experience/);
    const name = within(dialog).getByLabelText(/Full Name/);
    fireEvent.change(name, { target: { value: "" } });
    fireEvent.blur(input);
    await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
    expect(name).not.toHaveAttribute("aria-invalid", "true");
    fireEvent.change(input, { target: { value: "Beginner" } });
    expect(input).not.toHaveAttribute("aria-invalid", "true");
    fireEvent.blur(input);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(input).not.toHaveAttribute("aria-invalid", "true");
  });
  test("checks the phone number with libphonenumber on blur and on submit", async () => {
    const phone = formField({
      id: "field-phone",
      name: "phone",
      label: "Phone",
      fieldType: "phone",
      isRequired: true,
      sortOrder: 3,
    });
    api = installApi({ formFields: [...baseFields, phone] });
    render(
      <RegistrationCard
        event={event}
        user={verifiedUser}
        availability={availability([workshopTier])}
      />,
    );
    const dialog = await openModal();
    const input = await within(dialog).findByPlaceholderText("Phone number");
    fireEvent.change(input, { target: { value: "98765" } });
    fireEvent.blur(input);
    expect(
      await within(dialog).findByText("Phone number is too short"),
    ).toBeInTheDocument();
    const pay = await within(dialog).findByRole("button", {
      name: "Pay ₹200.00",
    });
    await waitFor(() => expect(pay).toBeEnabled());
    fireEvent.click(pay);
    expect(
      await within(dialog).findAllByText("Phone number is too short"),
    ).not.toHaveLength(0);
    expect(api.postSpy).not.toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.CREATE,
      expect.anything(),
      expect.anything(),
    );
    fireEvent.change(input, { target: { value: "9876543210" } });
    expect(within(dialog).queryByText("Phone number is too short")).toBeNull();
  });
  test("paginates only when a later page has visible fields", async () => {
    const pageTwo = formField({
      id: "field-company",
      name: "company",
      label: "Company",
      page: 2,
      isRequired: true,
      sortOrder: 3,
    });
    api = installApi({
      tiers: [freeTier],
      formFields: [...baseFields, pageTwo],
    });
    render(
      <RegistrationCard
        event={event}
        user={verifiedUser}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal();
    await within(dialog).findByLabelText(/Full Name/);
    expect(
      within(dialog).queryByRole("button", { name: "Register" }),
    ).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Back" })).toBeNull();

    const nextButton = within(dialog).getByRole("button", { name: /Next/ });
    fireEvent.click(nextButton);
    expect(await within(dialog).findByLabelText(/Company/)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Full Name/)).toBeNull();
    const register = within(dialog).getByRole("button", { name: "Register" });
    // Arriving on the last page must not submit by itself. If React reused the
    // Next button as the submit button, the browser would submit the form as soon
    // as the Next click finished, so they have to be different elements.
    expect(register).not.toBe(nextButton);
    expect(register).toHaveAttribute("type", "submit");
    expect(within(dialog).queryByText(/Company is required/)).toBeNull();
    expect(api.postSpy).not.toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.CREATE,
      expect.anything(),
      expect.anything(),
    );

    fireEvent.click(within(dialog).getByRole("button", { name: "Back" }));
    expect(await within(dialog).findByLabelText(/Full Name/)).toHaveValue(
      "Priya Sharma",
    );
  });

  test("shows an error with Retry when the form fields fail to load", async () => {
    api = installApi({ tiers: [freeTier] });
    let attempts = 0;
    api.getSpy.mockImplementation(async (url: string) => {
      if (url === API_ENDPOINTS.FORMS.GET_ALL(event.id)) {
        attempts += 1;
        if (attempts === 1) throw badRequest("Form unavailable", 500);
        return { data: baseFields } as never;
      }
      return { data: { hasActiveOrder: false, order: null } } as never;
    });
    render(
      <RegistrationCard
        event={event}
        user={null}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal();
    expect(
      await within(dialog).findByText("Form unavailable"),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Retry" }));
    expect(
      await within(dialog).findByLabelText(/Full Name/),
    ).toBeInTheDocument();
  });
});
