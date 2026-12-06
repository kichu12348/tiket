import { mock, spyOn } from "bun:test";
import api from "@/lib/api";
import * as authApi from "@/api/auth";
import * as authServer from "@/api/authServer";
import * as formsApi from "@/api/forms";
import { API_ENDPOINTS } from "@/constants/config";
import type { Availability, AvailabilityTier, Quote } from "@/types/commerce";
import type { Event } from "@/types/event";
import type { FormField } from "@/types/form";
import type { CreateOrderPayload } from "@/types/order";

// bun's mock.module is process-wide, and other test files replace
// "@/api/forms" and "@/api/auth" with partial stubs. Pin both to thin wrappers
// over the axios instance (which installApi spies on) for these tests, then put
// back whatever was installed before.
const previousForms = { ...formsApi };
const previousAuth = { ...authApi };

export function pinApiModules() {
  mock.module("@/api/forms", () => ({
    ...previousForms,
    getFormFields: async (eventId: string) =>
      (await api.get(API_ENDPOINTS.FORMS.GET_ALL(eventId))).data,
  }));
  mock.module("@/api/auth", () => ({
    ...previousAuth,
    getMe: async () => {
      try {
        return (await api.get(API_ENDPOINTS.AUTH.ME)).data?.user ?? null;
      } catch {
        return null;
      }
    },
  }));
}

export function unpinApiModules() {
  mock.module("@/api/forms", () => previousForms);
  mock.module("@/api/auth", () => previousAuth);
}

export const event: Event = {
  id: "evt-1",
  title: "Guest Flow Summit",
  description: null,
  coverImage: null,
  theme: {
    preset: "minimal",
    mode: "dark",
    color: "#2563eb",
    extractedPalette: null,
    fontFamily: "'Poppins', sans-serif",
  },
  locationType: "online",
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

export const freeTier: AvailabilityTier = {
  id: "11111111-1111-4111-8111-111111111111",
  eventId: event.id,
  name: "General Admission",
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

export const workshopTier: AvailabilityTier = {
  ...freeTier,
  id: "22222222-2222-4222-8222-222222222222",
  name: "Workshop",
  price: "200.00",
};

export const proTier: AvailabilityTier = {
  ...freeTier,
  id: "33333333-3333-4333-8333-333333333333",
  name: "Pro Pass",
  price: "500.00",
};

export function availability(
  tiers: AvailabilityTier[],
  remaining: number | null = null,
  hasCoupons = false,
): Availability {
  return {
    version: 1,
    remaining,
    serverTime: event.createdAt,
    hasCoupons,
    tiers,
  };
}

export function formField(overrides: Partial<FormField> & { id: string }): FormField {
  return {
    eventId: event.id,
    name: overrides.id,
    label: overrides.id,
    fieldType: "text",
    isRequired: false,
    options: null,
    sortOrder: 0,
    page: 1,
    createdAt: event.createdAt,
    ...overrides,
  };
}

export const nameField = formField({
  id: "field-name",
  name: "name",
  label: "Full Name",
  isRequired: true,
  isLocked: true,
  sortOrder: 0,
});

export const emailField = formField({
  id: "field-email",
  name: "email",
  label: "Email Address",
  fieldType: "email",
  isRequired: true,
  isLocked: true,
  sortOrder: 1,
});

export const baseFields: FormField[] = [nameField, emailField];

export const verifiedUser = {
  id: "user-1",
  name: "Priya Sharma",
  email: "priya@example.com",
};

export function buildQuote(
  tier: AvailabilityTier,
  options: {
    code?: string;
    discountPaise?: number;
    platformFeePaise?: number;
  } = {},
): Quote {
  const unitPricePaise = Math.round(Number(tier.price) * 100);
  const discountPaise = options.discountPaise ?? 0;
  const platformFeePaise = options.platformFeePaise ?? 0;
  const totalPaise = unitPricePaise - discountPaise + platformFeePaise;
  return {
    totalPaise,
    currency: "INR",
    policy: { version: "test-v1" },
    coupon: options.code
      ? {
          code: options.code,
          kind: "fixed",
          value: discountPaise,
          ticketTypeIds: [],
        }
      : null,
    lines: [
      {
        ticketTypeId: tier.id,
        unitPricePaise,
        discountPaise,
        ticketTaxPaise: 0,
        platformFeePaise,
        feeTaxPaise: 0,
        totalPaise,
        passFeeToCustomer: true,
      },
    ],
  };
}

export interface ActiveOrderBody {
  id: string;
  status: "pending" | "completed" | "pending_approval";
  totalAmount: string;
  ticketId: string | null;
  ticketTypeName: string | null;
}

export interface ApiScenario {
  formFields: FormField[];
  tiers: AvailabilityTier[];
  /** Order the server reports for the signed-in buyer. */
  order: ActiveOrderBody | null;
  /** Called for every quote request; defaults to the plain tier price. */
  quote?: (payload: CreateOrderPayload) => Quote;
  /** Called for create-order requests; defaults to a completed free order. */
  createOrder?: (payload: CreateOrderPayload) => unknown;
  /** Order that only exists once the guest has verified their email. */
  orderAfterVerify?: ActiveOrderBody;
  me: typeof verifiedUser | null;
}

export function installApi(overrides: Partial<ApiScenario> = {}) {
  const scenario: ApiScenario = {
    formFields: baseFields,
    tiers: [freeTier, workshopTier, proTier],
    order: null,
    me: verifiedUser,
    ...overrides,
  };

  const getSpy = spyOn(api, "get").mockImplementation(async (url: string) => {
    if (url === API_ENDPOINTS.FORMS.GET_ALL(event.id)) {
      return { data: scenario.formFields } as never;
    }
    if (url === API_ENDPOINTS.AUTH.ME) {
      return { data: { user: scenario.me } } as never;
    }
    if (
      url === API_ENDPOINTS.ORDERS.GET(event.id) ||
      url === API_ENDPOINTS.ORDERS.GET("ord-1")
    ) {
      const order =
        scenario.order ??
        (otpVerifySpy.mock.calls.length > 0 ? scenario.orderAfterVerify : null) ??
        null;
      return {
        data: order
          ? { hasActiveOrder: true, order }
          : { hasActiveOrder: false, order: null },
      } as never;
    }
    return { data: {} } as never;
  });

  const postSpy = spyOn(api, "post").mockImplementation(
    async (url: string, body?: unknown) => {
      const payload = body as CreateOrderPayload;
      if (url === API_ENDPOINTS.ORDERS.QUOTE) {
        const tier = scenario.tiers.find((t) => t.id === payload.ticketTypeId);
        const data = scenario.quote
          ? scenario.quote(payload)
          : buildQuote(tier ?? freeTier);
        return { data } as never;
      }
      if (url === API_ENDPOINTS.ORDERS.CREATE) {
        const data = scenario.createOrder
          ? scenario.createOrder(payload)
          : {
              order: {
                id: "ord-1",
                eventId: event.id,
                status: "completed",
                totalAmount: "0.00",
              },
              ticketId: "tkt-1",
              razorpayOrder: null,
            };
        scenario.order = {
          id: "ord-1",
          status: "completed",
          totalAmount: "0.00",
          ticketId: "tkt-1",
          ticketTypeName: "General Admission",
        };
        return { data } as never;
      }
      return { data: {} } as never;
    },
  );

  const otpSendSpy = spyOn(authServer, "otpSendServer").mockResolvedValue({
    message: "OTP sent successfully",
  });
  const otpVerifySpy = spyOn(authServer, "otpVerifyServer").mockResolvedValue({
    token: "jwt-guest-token",
    message: "Login successful",
    user: verifiedUser,
  });

  return {
    scenario,
    getSpy,
    postSpy,
    otpSendSpy,
    otpVerifySpy,
    restore: () => {
      getSpy.mockRestore();
      postSpy.mockRestore();
      otpSendSpy.mockRestore();
      otpVerifySpy.mockRestore();
    },
  };
}
