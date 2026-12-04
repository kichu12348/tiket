import "@/happydom";
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import React from "react";
import { AxiosError } from "axios";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import RegistrationForm from "../index";
import { normalizeAndSortFormFields } from "../utils";
import api from "@/lib/api";
import * as authServer from "@/api/authServer";
import * as availabilityHooks from "@/hooks/useAvailability";
import { API_ENDPOINTS } from "@/constants/config";
import type { Event } from "@/types/event";
import type { TicketType } from "@/types/ticketType";
import type { FormField } from "@/types/form";
import type { CreateOrderPayload } from "@/types/order";
import { ticketSelectionSearchSchema } from "../../../../utils/ticketSelection";

const baseEvent: Event = {
  id: "evt-guest-1",
  title: "Guest Flow Summit",
  description: "Testing guest checkout",
  coverImage: null,
  theme: {
    preset: "minimal",
    mode: "dark",
    color: "#000000",
    extractedPalette: null,
    fontFamily: "'Inter', sans-serif",
  },
  locationType: "online",
  locationDetails: { link: "https://example.com" },
  startDate: "2027-01-10T10:00:00.000Z",
  endDate: "2027-01-10T18:00:00.000Z",
  timezone: "Asia/Kolkata",
  registrationStart: "2026-01-01T00:00:00.000Z",
  registrationEnd: "2027-01-09T23:59:59.000Z",
  requireApproval: false,
  capacity: 100,
  status: "published",
  slug: "guest-flow-summit",
  organizationId: "org-1",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const singleFreeTicket: TicketType = {
  id: "tt-free-1",
  eventId: "evt-guest-1",
  name: "General Admission",
  description: "Free pass",
  price: "0.00",
  quantityLimit: 100,
  saleStart: null,
  saleEnd: null,
  isHidden: false,
  isClosed: false,
  isRefundable: false,
  refundableUntil: null,
  isTransferable: false,
  maxTransfers: 0,
  passFeeToCustomer: true,
  sortOrder: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const formFields: FormField[] = [
  {
    id: "field-name",
    eventId: "evt-guest-1",
    name: "name",
    label: "Full Name",
    fieldType: "text",
    isRequired: true,
    options: null,
    sortOrder: 0,
    page: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "field-email",
    eventId: "evt-guest-1",
    name: "email",
    label: "Email Address",
    fieldType: "email",
    isRequired: true,
    options: null,
    sortOrder: 1,
    page: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

const workshop = {
  ...singleFreeTicket,
  id: "11111111-1111-4111-8111-111111111111",
  name: "Workshop",
  price: "200.00",
};
const community = {
  ...singleFreeTicket,
  id: "22222222-2222-4222-8222-222222222222",
  name: "Community",
};

describe("RegistrationForm guest-first and ticket handoff", () => {
  const spies: { mockRestore: () => void }[] = [];

  afterEach(() => {
    for (const s of spies) {
      s.mockRestore();
    }
    spies.length = 0;
    localStorage.clear();
  });

  test("shows EmptyState when no active tickets exist", () => {
    const getSpy = spyOn(api, "get").mockResolvedValue({ data: null } as never);
    spies.push(getSpy);

    render(
      <RegistrationForm
        event={baseEvent}
        user={null}
        ticketTypes={[]}
        formFields={formFields}
      />,
    );

    expect(screen.getByText("Tickets Unavailable")).toBeInTheDocument();
  });

  test("auto-skips ticket selection for single active ticket, fetches server quote, and verifies guest OTP on submit", async () => {
    let activeOrderCreated = false;

    const getSpy = spyOn(api, "get").mockImplementation((url: string) => {
      if (url === API_ENDPOINTS.COMMERCE.AVAILABILITY(baseEvent.id)) {
        return Promise.resolve({
          data: {
            version: 1,
            remaining: 50,
            serverTime: new Date().toISOString(),
            tiers: [{ ...singleFreeTicket, remaining: 50 }],
          },
        } as never);
      }
      if (url === API_ENDPOINTS.AUTH.ME) {
        return Promise.resolve({
          data: {
            user: {
              id: "user-guest-1",
              name: "Priya Sharma",
              email: "priya@example.com",
            },
          },
        } as never);
      }
      if (url === API_ENDPOINTS.ORDERS.GET(baseEvent.id)) {
        return Promise.resolve({
          data: activeOrderCreated
            ? {
                hasActiveOrder: true,
                order: {
                  id: "ord-1",
                  status: "completed",
                  totalAmount: "0.00",
                  ticketId: "tkt-1",
                  ticketTypeName: "General Admission",
                },
              }
            : { hasActiveOrder: false, order: null },
        } as never);
      }
      return Promise.resolve({ data: {} } as never);
    });
    spies.push(getSpy);

    const postSpy = spyOn(api, "post").mockImplementation((url: string) => {
      if (url === API_ENDPOINTS.ORDERS.QUOTE) {
        return Promise.resolve({
          data: {
            totalPaise: 0,
            currency: "INR",
            lines: [
              {
                ticketTypeId: singleFreeTicket.id,
                unitPricePaise: 0,
                discountPaise: 0,
                ticketTaxPaise: 0,
                platformFeePaise: 0,
                feeTaxPaise: 0,
                totalPaise: 0,
                passFeeToCustomer: true,
              },
            ],
            policy: { version: "zero-v1" },
            coupon: null,
          },
        } as never);
      }
      if (url === API_ENDPOINTS.ORDERS.CREATE) {
        activeOrderCreated = true;
        return Promise.resolve({
          data: {
            order: {
              id: "ord-1",
              eventId: baseEvent.id,
              status: "completed",
              totalAmount: "0.00",
            },
            ticketId: "tkt-1",
            razorpayOrder: null,
          },
        } as never);
      }
      return Promise.resolve({ data: {} } as never);
    });
    spies.push(postSpy);

    const otpSendSpy = spyOn(authServer, "otpSendServer").mockResolvedValue({
      message: "OTP sent successfully",
    });
    const otpVerifySpy = spyOn(authServer, "otpVerifyServer").mockResolvedValue(
      {
        token: "jwt-guest-token",
        message: "Login successful",
        user: {
          id: "user-guest-1",
          name: "Priya Sharma",
          email: "priya@example.com",
        },
      },
    );
    spies.push(otpSendSpy, otpVerifySpy);

    render(
      <RegistrationForm
        event={baseEvent}
        user={null}
        ticketTypes={[singleFreeTicket]}
        formFields={formFields}
      />,
    );

    // Auto-skipped ticket selection: starts on Details step with no Change Ticket button or Pass step
    expect(screen.queryByText("Pass")).not.toBeInTheDocument();
    expect(screen.queryByText("Change Ticket")).not.toBeInTheDocument();
    expect(screen.getByText("General Admission")).toBeInTheDocument();

    // Fill guest name & email
    const nameInput = screen.getByLabelText(/Full Name/i);
    const emailInput = screen.getByLabelText(/Email Address/i);
    fireEvent.change(nameInput, { target: { value: "Priya Sharma" } });
    fireEvent.change(emailInput, { target: { value: "priya@example.com" } });

    // Continue to Checkout Review
    fireEvent.click(
      screen.getByRole("button", { name: /Continue to Review/i }),
    );

    await waitFor(() => {
      expect(screen.getByText("Review & Confirm")).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Register Now" }),
      ).not.toBeDisabled();
    });

    expect(postSpy).toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.QUOTE,
      expect.objectContaining({
        eventId: baseEvent.id,
        ticketTypeId: singleFreeTicket.id,
        formResponses: expect.arrayContaining([
          { fieldId: "field-name", responseValue: "Priya Sharma" },
        ]),
      }),
    );
    expect(postSpy).not.toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.QUOTE,
      expect.objectContaining({ purchases: expect.anything() }),
    );

    // Click Register Now as guest -> opens GuestOtpModal and sends OTP
    fireEvent.click(screen.getByRole("button", { name: "Register Now" }));

    await waitFor(() => {
      expect(screen.getByText("Verify your email")).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(otpSendSpy).toHaveBeenCalledWith({
        data: { email: "priya@example.com", name: "Priya Sharma" },
      });
    });

    // Enter 6-digit OTP and verify
    const otpInput = screen.getByLabelText(/6-digit verification code/i);
    fireEvent.change(otpInput, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify & Continue" }));

    await waitFor(() => {
      expect(otpVerifySpy).toHaveBeenCalledWith({
        data: { email: "priya@example.com", otp: "123456" },
      });
    });

    // Order created immediately after OTP verification
    await waitFor(() => {
      expect(screen.getByText("Registration Confirmed!")).toBeInTheDocument();
    });

    expect(postSpy).toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.CREATE,
      expect.objectContaining({
        eventId: baseEvent.id,
        ticketTypeId: singleFreeTicket.id,
      }),
      expect.objectContaining({
        headers: expect.objectContaining({
          "Idempotency-Key": expect.any(String),
        }),
      }),
    );
  });

  test("honors an explicit legacy ticket link when multiple tiers exist", () => {
    spies.push(spyOn(api, "get").mockResolvedValue({ data: null } as never));
    render(
      <RegistrationForm
        event={baseEvent}
        user={null}
        ticketTypes={[workshop, community]}
        formFields={formFields}
        selection={{ t: community.id }}
      />,
    );
    expect(screen.getByText("Community")).toBeInTheDocument();
    expect(screen.queryByText("Workshop")).toBeNull();
    expect(screen.getByRole("link", { name: "Change Ticket" })).toHaveAttribute(
      "href",
      `/${baseEvent.slug}?t=${community.id}`,
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      `/signin?redirect=%2F${baseEvent.slug}%2Fform%3Ft%3D${community.id}`,
    );
  });

  test("search schema keeps a single ticket and drops legacy cart params", () => {
    expect(
      ticketSelectionSearchSchema.parse({ t: workshop.id, cart: "[]" }),
    ).toEqual({ t: workshop.id });
  });

  test("returns a stale selection to the event page when refreshed stock sells out", () => {
    const availability = {
      version: 1,
      remaining: 10,
      serverTime: new Date().toISOString(),
      tiers: [
        { ...workshop, remaining: 0 },
        { ...community, remaining: 5 },
      ],
    };
    const initial = {
      availability: null,
      refreshAvailability: async () => availability,
      remaining: null,
      version: 0,
      tiers: [],
      serverTime: "",
    };
    const hook = spyOn(availabilityHooks, "useAvailability").mockReturnValue(
      initial,
    );
    spies.push(hook);
    const props = {
      event: baseEvent,
      user: null,
      ticketTypes: [workshop, community],
      formFields,
      selection: { t: workshop.id },
    };
    const { rerender } = render(<RegistrationForm {...props} />);
    expect(
      screen.getByRole("button", { name: "Continue to Review" }),
    ).toBeInTheDocument();
    hook.mockReturnValue({ ...initial, ...availability, availability });
    rerender(<RegistrationForm {...props} />);
    expect(
      screen.getByText(/Your selection is no longer available/),
    ).toBeInTheDocument();
    const href =
      screen
        .getByRole("link", { name: "Back to Event" })
        .getAttribute("href") ?? "";
    expect(new URL(href, "http://localhost").searchParams.get("t")).toBe(
      workshop.id,
    );
    expect(
      screen.queryByRole("button", { name: "Continue to Review" }),
    ).toBeNull();
  });

  test("quotes and submits one ticket with its tier-specific answers", async () => {
    let created = false;
    const getSpy = spyOn(api, "get").mockImplementation(
      async (url) =>
        ({
          data:
            url === API_ENDPOINTS.COMMERCE.AVAILABILITY(baseEvent.id)
              ? {
                  version: 1,
                  remaining: 10,
                  serverTime: new Date().toISOString(),
                  tiers: [
                    { ...workshop, remaining: 5 },
                    { ...community, remaining: 5 },
                  ],
                }
              : created
                ? {
                    hasActiveOrder: true,
                    order: { id: "order-1", status: "completed" },
                  }
                : { hasActiveOrder: false, order: null },
        }) as never,
    );
    const postSpy = spyOn(api, "post").mockImplementation(
      async (url, data) => {
        if (url === API_ENDPOINTS.ORDERS.QUOTE) {
          const payload = data as CreateOrderPayload;
          const discounted = Boolean(payload.code);
          return {
            data: {
              totalPaise: discounted ? 0 : 20850,
              currency: "INR",
              policy: { version: "1" },
              coupon: discounted
                ? {
                    code: "FREE",
                    kind: "fixed",
                    value: 20000,
                    ticketTypeIds: [],
                  }
                : null,
              lines: [
                {
                  ticketTypeId: payload.ticketTypeId,
                  unitPricePaise: 20000,
                  discountPaise: discounted ? 20000 : 0,
                  platformFeePaise: discounted ? 0 : 850,
                },
              ],
            },
          } as never;
        }
        created = true;
        return {
          data: {
            order: { id: "order-1", status: "completed", totalAmount: "0.00" },
            ticketId: "pass-1",
          },
        } as never;
      },
    );
    spies.push(getSpy, postSpy);
    const question: FormField = {
      ...formFields[0]!,
      id: "field-experience",
      name: "experience",
      label: "Workshop Experience",
      isRequired: false,
      conditions: {
        match: "all",
        thenAction: "require",
        elseAction: "hide",
        rules: [
          {
            sourceType: "ticketType",
            sourceId: "ticketTypeId",
            operator: "equals",
            value: workshop.id,
          },
        ],
      },
    };
    render(
      <RegistrationForm
        event={baseEvent}
        user={{ id: "buyer", name: "Priya Sharma", email: "priya@example.com" }}
        ticketTypes={[workshop, community]}
        formFields={[...formFields, question]}
        selection={{ t: workshop.id }}
      />,
    );
    expect(screen.getAllByLabelText(/Workshop Experience/)).toHaveLength(1);
    const next = screen.getByRole("button", { name: "Continue to Review" });
    fireEvent.click(next);
    expect(
      await screen.findByText(/Workshop Experience is required/),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Workshop Experience/), {
      target: { value: "Beginner" },
    });
    fireEvent.click(next);
    expect(
      await screen.findByRole("button", { name: "Pay ₹208.50" }),
    ).toBeEnabled();
    expect(screen.getByText("Workshop")).toBeInTheDocument();
    expect(screen.queryByText(/×/)).toBeNull();
    const formResponses = [
      { fieldId: "field-name", responseValue: "Priya Sharma" },
      { fieldId: "field-email", responseValue: "priya@example.com" },
      { fieldId: question.id, responseValue: "Beginner" },
    ];
    expect(postSpy).toHaveBeenCalledWith(API_ENDPOINTS.ORDERS.QUOTE, {
      eventId: baseEvent.id,
      ticketTypeId: workshop.id,
      formResponses,
      code: undefined,
    });
    fireEvent.change(screen.getByPlaceholderText("Enter coupon code"), {
      target: { value: "FREE" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const register = await screen.findByRole("button", {
      name: "Register Now",
    });
    await waitFor(() => expect(register).toBeEnabled());
    fireEvent.click(register);
    expect(
      await screen.findByRole("link", { name: "View Entry Pass" }),
    ).toHaveAttribute("href", "/passes/pass-1");
    expect(postSpy).toHaveBeenCalledWith(
      API_ENDPOINTS.ORDERS.CREATE,
      {
        eventId: baseEvent.id,
        ticketTypeId: workshop.id,
        formResponses,
        code: "FREE",
      },
      expect.anything(),
    );
  });

  describe("guest who is already registered", () => {
    const verifiedUser = {
      id: "user-guest-1",
      name: "Priya Sharma",
      email: "priya@example.com",
    };
    const existingOrder = {
      hasActiveOrder: true,
      order: {
        id: "ord-existing",
        status: "completed",
        totalAmount: "0.00",
        ticketId: "tkt-existing",
        ticketTypeName: "General Admission",
      },
    };

    async function submitAsGuest() {
      render(
        <RegistrationForm
          event={baseEvent}
          user={null}
          ticketTypes={[singleFreeTicket]}
          formFields={formFields}
        />,
      );
      fireEvent.change(screen.getByLabelText(/Full Name/i), {
        target: { value: "Priya Sharma" },
      });
      fireEvent.change(screen.getByLabelText(/Email Address/i), {
        target: { value: "priya@example.com" },
      });
      fireEvent.click(
        screen.getByRole("button", { name: /Continue to Review/i }),
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "Register Now" }),
      );
      await screen.findByText("Verify your email");
      fireEvent.change(screen.getByLabelText(/6-digit verification code/i), {
        target: { value: "123456" },
      });
      fireEvent.click(
        screen.getByRole("button", { name: "Verify & Continue" }),
      );
    }

    function mockAuth() {
      const send = spyOn(authServer, "otpSendServer").mockResolvedValue({
        message: "OTP sent successfully",
      });
      const verify = spyOn(authServer, "otpVerifyServer").mockResolvedValue({
        token: "jwt-guest-token",
        message: "Login successful",
        user: verifiedUser,
      });
      spies.push(send, verify);
      return verify;
    }

    const quoteResponse = {
      data: {
        totalPaise: 0,
        currency: "INR",
        lines: [
          {
            ticketTypeId: singleFreeTicket.id,
            unitPricePaise: 0,
            discountPaise: 0,
            ticketTaxPaise: 0,
            platformFeePaise: 0,
            feeTaxPaise: 0,
            totalPaise: 0,
            passFeeToCustomer: true,
          },
        ],
        policy: { version: "zero-v1" },
        coupon: null,
      },
    };

    test("shows Already Registered without creating an order when an active order exists after OTP", async () => {
      const verify = mockAuth();
      spies.push(
        spyOn(api, "get").mockImplementation(async (url: string) => {
          if (url === API_ENDPOINTS.COMMERCE.AVAILABILITY(baseEvent.id)) {
            return {
              data: {
                version: 1,
                remaining: 50,
                serverTime: new Date().toISOString(),
                tiers: [{ ...singleFreeTicket, remaining: 50 }],
              },
            } as never;
          }
          if (url === API_ENDPOINTS.ORDERS.GET(baseEvent.id)) {
            return {
              data: verify.mock.calls.length > 0
                ? existingOrder
                : { hasActiveOrder: false, order: null },
            } as never;
          }
          return { data: {} } as never;
        }),
      );
      const postSpy = spyOn(api, "post").mockImplementation(
        async (url: string) =>
          (url === API_ENDPOINTS.ORDERS.QUOTE ? quoteResponse : { data: {} }) as never,
      );
      spies.push(postSpy);

      await submitAsGuest();

      expect(
        await screen.findByText("Already Registered"),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "View Entry Pass" }),
      ).toHaveAttribute("href", "/passes/tkt-existing");
      expect(postSpy).not.toHaveBeenCalledWith(
        API_ENDPOINTS.ORDERS.CREATE,
        expect.anything(),
        expect.anything(),
      );
    });

    test("refreshes the order status when checkout answers 409 and shows Already Registered", async () => {
      let conflicted = false;
      spies.push(
        spyOn(api, "get").mockImplementation(async (url: string) => {
          if (url === API_ENDPOINTS.COMMERCE.AVAILABILITY(baseEvent.id)) {
            return {
              data: {
                version: 1,
                remaining: 50,
                serverTime: new Date().toISOString(),
                tiers: [{ ...singleFreeTicket, remaining: 50 }],
              },
            } as never;
          }
          if (url === API_ENDPOINTS.ORDERS.GET(baseEvent.id)) {
            return {
              data: conflicted
                ? existingOrder
                : { hasActiveOrder: false, order: null },
            } as never;
          }
          return { data: {} } as never;
        }),
      );
      const postSpy = spyOn(api, "post").mockImplementation(
        async (url: string) => {
          if (url === API_ENDPOINTS.ORDERS.QUOTE) return quoteResponse as never;
          conflicted = true;
          throw new AxiosError(
            "Conflict",
            "ERR_BAD_REQUEST",
            undefined,
            undefined,
            {
              status: 409,
              data: { error: "You are already registered for this event." },
            } as never,
          );
        },
      );
      spies.push(postSpy);
      mockAuth();

      await submitAsGuest();

      expect(
        await screen.findByText("Already Registered"),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "View Entry Pass" }),
      ).toHaveAttribute("href", "/passes/tkt-existing");
      expect(postSpy).toHaveBeenCalledWith(
        API_ENDPOINTS.ORDERS.CREATE,
        {
          eventId: baseEvent.id,
          ticketTypeId: singleFreeTicket.id,
          formResponses: expect.any(Array),
          code: undefined,
        },
        expect.anything(),
      );
    });
  });
  test("normalizeAndSortFormFields renders name, locked email, and phone before custom or duplicate unlocked fields", () => {
    const unsorted: FormField[] = [
      {
        id: "f-name",
        eventId: "evt-1",
        name: "name",
        label: "Full Name",
        fieldType: "text",
        isRequired: true,
        isLocked: true,
        options: null,
        sortOrder: 0,
        page: 1,
        createdAt: "2026-11-28T20:01:37.865Z",
      },
      {
        id: "f-dup-email",
        eventId: "evt-1",
        name: "email",
        label: "email",
        fieldType: "email",
        isRequired: true,
        isLocked: false,
        options: [""],
        sortOrder: 0,
        page: 1,
        createdAt: "2026-11-28T20:05:22.051Z",
      },
      {
        id: "f-locked-email",
        eventId: "evt-1",
        name: "email",
        label: "Email",
        fieldType: "email",
        isRequired: true,
        isLocked: true,
        options: null,
        sortOrder: 1,
        page: 1,
        createdAt: "2026-11-28T20:01:37.865Z",
      },
      {
        id: "f-phone",
        eventId: "evt-1",
        name: "phone",
        label: "Phone",
        fieldType: "phone",
        isRequired: false,
        isLocked: false,
        options: null,
        sortOrder: 2,
        page: 1,
        createdAt: "2026-11-28T20:02:00.000Z",
      },
    ];

    const sorted = normalizeAndSortFormFields(unsorted);
    expect(sorted.map((f) => f.id)).toEqual([
      "f-name",
      "f-locked-email",
      "f-phone",
      "f-dup-email",
    ]);
  });
});
