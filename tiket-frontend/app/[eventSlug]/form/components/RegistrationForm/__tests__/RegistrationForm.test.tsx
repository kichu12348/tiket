import "@/happydom";
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import RegistrationForm from "../index";
import { normalizeAndSortFormFields } from "../utils";
import api from "@/lib/api";
import * as authServer from "@/api/authServer";
import { API_ENDPOINTS } from "@/constants/config";
import type { Event } from "@/types/event";
import type { TicketType } from "@/types/ticketType";
import type { FormField } from "@/types/form";

const baseEvent: Event = {
  id: "evt-guest-1",
  title: "Guest Flow Summit",
  description: "Testing guest checkout",
  coverImage: null,
  color: "#000000",
  locationType: "online",
  locationDetails: { link: "https://example.com" },
  startDate: "2027-01-10T10:00:00.000Z",
  endDate: "2027-01-10T18:00:00.000Z",
  timezone: "Asia/Kolkata",
  registrationStart: "2026-01-01T00:00:00.000Z",
  registrationEnd: "2027-01-09T23:59:59.000Z",
  fontFamily: "'Inter', sans-serif",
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
  maxPerUser: 1,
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

describe("RegistrationForm guest-first & single-ticket flow", () => {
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
    const otpVerifySpy = spyOn(authServer, "otpVerifyServer").mockResolvedValue({
      token: "jwt-guest-token",
      message: "Login successful",
      user: {
        id: "user-guest-1",
        name: "Priya Sharma",
        email: "priya@example.com",
      },
    });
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
    fireEvent.click(screen.getByRole("button", { name: /Continue to Review/i }));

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
        purchases: expect.arrayContaining([
          expect.objectContaining({ ticketTypeId: singleFreeTicket.id }),
        ]),
      }),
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
      expect.objectContaining({ eventId: baseEvent.id }),
      expect.objectContaining({
        headers: expect.objectContaining({
          "Idempotency-Key": expect.any(String),
        }),
      }),
    );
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
