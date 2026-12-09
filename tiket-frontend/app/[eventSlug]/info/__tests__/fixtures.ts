import { mock } from "bun:test";
import * as eventsApi from "@/api/events";
import * as ticketsApi from "@/api/tickets";
import type { Event } from "@/types/event";
import type {
  EventRegistration,
  ReceiptLineItem,
  RegistrationOrder,
  RegistrationTicket,
} from "@/types/registration";

// bun's mock.module is process-wide and other test files replace these modules
// with partial stubs. Pin the two calls the info page makes, then put back
// whatever was installed before.
const previousTickets = { ...ticketsApi };
const previousEvents = { ...eventsApi };

export function pinInfoApi(
  getRegistration: (eventId: string) => Promise<EventRegistration>,
) {
  mock.module("@/api/tickets", () => ({
    ...previousTickets,
    getEventRegistration: getRegistration,
  }));
  mock.module("@/api/events", () => ({
    ...previousEvents,
    getEventHosts: async () => [],
  }));
}

export function unpinInfoApi() {
  mock.module("@/api/tickets", () => previousTickets);
  mock.module("@/api/events", () => previousEvents);
}

export const event: Event = {
  id: "evt-1",
  title: "Guest Flow Summit",
  description: "<p>An <strong>evening</strong> of talks.</p>",
  coverImage: null,
  theme: {
    preset: "minimal",
    mode: "dark",
    color: "#2563eb",
    extractedPalette: null,
    fontFamily: "'Poppins', sans-serif",
  },
  locationType: "offline",
  locationDetails: null,
  startDate: "2099-01-10T10:00:00.000Z",
  endDate: "2099-01-10T18:00:00.000Z",
  timezone: "Asia/Kolkata",
  registrationStart: null,
  registrationEnd: null,
  requireApproval: false,
  capacity: null,
  status: "published",
  slug: "guest-flow-summit",
  organizationId: "org-1",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

export const viewer = {
  id: "user-1",
  name: "Priya Sharma",
  email: "priya@example.com",
};

export function lineItem(
  overrides: Partial<ReceiptLineItem> = {},
): ReceiptLineItem {
  return {
    ticketId: "tkt-1",
    name: "General Admission",
    unitPricePaise: 100000,
    discountPaise: 0,
    taxPaise: 0,
    platformFeePaise: 0,
    feeTaxPaise: 0,
    gatewayFeePaise: 0,
    totalPaise: 100000,
    ...overrides,
  };
}

export function ticket(
  overrides: Partial<RegistrationTicket> = {},
): RegistrationTicket {
  return {
    id: "tkt-1",
    orderId: "ord-1",
    ticketTypeName: "General Admission",
    code: "GFS-482910",
    holderName: "Priya Sharma",
    status: "active",
    checkedInAt: null,
    pendingTransferTo: null,
    refundRequest: null,
    responses: [],
    ...overrides,
  };
}

export function order(
  overrides: Partial<RegistrationOrder> = {},
): RegistrationOrder {
  return {
    id: "ord-1",
    reference: "ORD1ABCD",
    createdAt: "2099-01-01T08:00:00.000Z",
    registrationStatus: "confirmed",
    paymentStatus: "success",
    isFree: false,
    currency: "INR",
    paymentProvider: "razorpay",
    transactionId: "pay_Abc123",
    paidAt: "2099-01-01T08:01:00.000Z",
    couponCode: null,
    items: [lineItem()],
    totals: {
      subtotalPaise: 100000,
      discountPaise: 0,
      taxPaise: 0,
      feesPaise: 0,
      totalPaise: 100000,
      refundedPaise: 0,
      netPaidPaise: 100000,
    },
    refunds: [],
    ...overrides,
  };
}

export function registration(
  overrides: Partial<EventRegistration> = {},
): EventRegistration {
  return {
    eventId: "evt-1",
    status: "confirmed",
    location: {
      type: "offline",
      details: {
        name: "Hall A",
        address: "1 MG Road",
        city: "Kochi",
        state: "Kerala",
        country: "India",
        link: null,
        placeId: null,
        lat: null,
        lng: null,
      },
    },
    tickets: [ticket()],
    orders: [order()],
    ...overrides,
  };
}
