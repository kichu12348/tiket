import "@/happydom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { AxiosError } from "axios";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { testRouterState } from "@/testing-library";
import { API_ENDPOINTS } from "@/constants/config";
import { generateBrandTheme } from "@/lib/color";
import type { FormField } from "@/types/form";
import RegistrationCard from "../../RegistrationCard";
import {
  availability,
  baseFields,
  buildQuote,
  event,
  formField,
  freeTier,
  installApi,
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
});

async function openModal(label: RegExp | string = /^(Register|Get Ticket|Request to Join)$/) {
  fireEvent.click(screen.getByRole("button", { name: label }));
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
  return new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    data: { error: message },
  } as never);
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
    expect(dialog.closest("[data-testid='registration-modal-root']")).toBe(root);
    const brand = generateBrandTheme(event.theme.color);
    expect(root.style.getPropertyValue("--brand-bg-color")).toBe(
      brand["--brand-bg-color"],
    );
    expect(root.style.getPropertyValue("--brand-active-bg-color")).toBe(
      brand["--brand-active-bg-color"],
    );
    expect(root.style.fontFamily).toContain("Poppins");
    expect(testRouterState.navigate).not.toHaveBeenCalled();
    expect(api.getSpy).toHaveBeenCalledWith(API_ENDPOINTS.FORMS.GET_ALL(event.id));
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
    expect(within(dialog).queryByRole("button", { name: /^Ticket/ })).toBeNull();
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
      expect.objectContaining({ eventId: event.id, ticketTypeId: workshopTier.id }),
    );

    fireEvent.click(within(dialog).getByRole("button", { name: /Ticket.*Workshop/ }));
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
      api!.postSpy.mock.calls.filter(([url]) => url === API_ENDPOINTS.ORDERS.QUOTE)
        .length;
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
          return buildQuote(workshopTier, { code: "SAVE50", discountPaise: 5000 });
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
    const trigger = within(dialog).getByRole("button", { name: "Add a coupon" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(within(dialog).getByLabelText("Coupon code")).toBeInTheDocument();
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await waitFor(() => expect(within(dialog).queryByLabelText("Coupon code")).toBeNull());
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

    fireEvent.click(within(dialog).getByRole("button", { name: "Add a coupon" }));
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
      expect.objectContaining({ code: "SAVE50", ticketTypeId: workshopTier.id }),
    );
    expect(within(dialog).queryByRole("button", { name: "Add a coupon" })).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Remove coupon" }));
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
    fireEvent.click(within(dialog).getByRole("button", { name: "Add a coupon" }));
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
    expect(within(dialog).queryByRole("button", { name: "Add a coupon" })).toBeNull();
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
    expect(within(dialog).queryByRole("button", { name: "Add a coupon" })).toBeNull();
    expect(api.postSpy).not.toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.QUOTE,
      expect.anything(),
    );
  });
});

describe("guest registration with inline OTP", () => {
  test("verifies the email, keeps answers on Back, then registers and confirms", async () => {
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

    expect(await within(dialog).findByText("Verify your email")).toBeInTheDocument();
    expect(api.otpSendSpy).toHaveBeenCalledWith({
      data: { email: "priya@example.com", name: "Priya Sharma" },
    });
    expect(within(dialog).getByRole("button", { name: /Verify/ })).toBeDisabled();
    expect(api.postSpy).not.toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.CREATE,
      expect.anything(),
      expect.anything(),
    );

    fireEvent.click(within(dialog).getByRole("button", { name: "Back" }));
    expect(within(dialog).getByLabelText(/Full Name/)).toHaveValue("Priya Sharma");
    expect(within(dialog).getByLabelText(/Email Address/)).toHaveValue(
      "priya@example.com",
    );

    fireEvent.click(within(dialog).getByRole("button", { name: "Register" }));
    await within(dialog).findByText("Verify your email");
    const code = within(dialog).getByLabelText(/6-digit verification code/i);
    fireEvent.change(code, { target: { value: "12ab34567" } });
    expect(code).toHaveValue("123456");
    fireEvent.click(within(dialog).getByRole("button", { name: /Verify/ }));

    expect(
      await within(dialog).findByText("Registration Confirmed"),
    ).toBeInTheDocument();
    expect(api.otpVerifySpy).toHaveBeenCalledWith({
      data: { email: "priya@example.com", otp: "123456" },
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
      },
      expect.objectContaining({
        headers: expect.objectContaining({ "Idempotency-Key": expect.any(String) }),
      }),
    );
    expect(
      within(dialog).getByRole("link", { name: "View Entry Pass" }),
    ).toHaveAttribute("href", "/passes/tkt-1");

    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
  });

  test("shows the OTP error and keeps the code editable when verification fails", async () => {
    api = installApi({ tiers: [freeTier] });
    api.otpVerifySpy.mockRejectedValue({
      status: 400,
      data: { error: "Invalid OTP" },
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
    await within(dialog).findByText("Verify your email");
    fireEvent.change(within(dialog).getByLabelText(/6-digit verification code/i), {
      target: { value: "000000" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Verify/ }));

    expect(await within(dialog).findByText("Invalid OTP")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/6-digit verification code/i)).toBeEnabled();
    expect(api.postSpy).not.toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.CREATE,
      expect.anything(),
      expect.anything(),
    );
  });

  test("shows Already Registered without creating an order when the email already has one", async () => {
    api = installApi({
      tiers: [freeTier],
      orderAfterVerify: {
        id: "ord-existing",
        status: "completed",
        totalAmount: "0.00",
        ticketId: "tkt-existing",
        ticketTypeName: "General Admission",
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
    await within(dialog).findByText("Verify your email");
    fireEvent.change(within(dialog).getByLabelText(/6-digit verification code/i), {
      target: { value: "123456" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Verify/ }));

    expect(await within(dialog).findByText("Already Registered")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: "View Entry Pass" }),
    ).toHaveAttribute("href", "/passes/tkt-existing");
    expect(api.postSpy).not.toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.CREATE,
      expect.anything(),
      expect.anything(),
    );
  });

  test("refreshes the order status when checkout answers 409", async () => {
    const context = installApi({
      tiers: [freeTier],
      createOrder: () => {
        context.scenario.order = {
          id: "ord-existing",
          status: "completed",
          totalAmount: "0.00",
          ticketId: "tkt-existing",
          ticketTypeName: "General Admission",
        };
        throw badRequest("You are already registered for this event.", 409);
      },
    });
    api = context;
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
    await within(dialog).findByText("Verify your email");
    fireEvent.change(within(dialog).getByLabelText(/6-digit verification code/i), {
      target: { value: "123456" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Verify/ }));

    expect(await within(dialog).findByText("Already Registered")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: "View Entry Pass" }),
    ).toHaveAttribute("href", "/passes/tkt-existing");
  });
});

describe("signed-in registration", () => {
  test("prefills name and email and registers without an OTP step", async () => {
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
    expect(api.otpSendSpy).not.toHaveBeenCalled();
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
    fireEvent.click(within(dialog).getByRole("button", { name: "Request to Join" }));

    expect(await within(dialog).findByText("Pending Approval")).toBeInTheDocument();
    expect(within(dialog).queryByRole("link", { name: "View Entry Pass" })).toBeNull();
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
    expect(await within(dialog).findByLabelText(/Workshop Experience/)).toBeInTheDocument();

    const pay = await within(dialog).findByRole("button", { name: "Pay ₹200.00" });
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

    fireEvent.click(within(dialog).getByRole("button", { name: /Ticket.*Workshop/ }));
    fireEvent.click(within(dialog).getByRole("radio", { name: /Pro Pass/ }));
    await waitFor(() =>
      expect(within(dialog).queryByLabelText(/Workshop Experience/)).toBeNull(),
    );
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
    api = installApi({ tiers: [freeTier], formFields: [...baseFields, pageTwo] });
    render(
      <RegistrationCard
        event={event}
        user={verifiedUser}
        availability={availability([freeTier])}
      />,
    );
    const dialog = await openModal();
    await within(dialog).findByLabelText(/Full Name/);
    expect(within(dialog).queryByRole("button", { name: "Register" })).toBeNull();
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
    expect(await within(dialog).findByText("Form unavailable")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Retry" }));
    expect(await within(dialog).findByLabelText(/Full Name/)).toBeInTheDocument();
  });
});
