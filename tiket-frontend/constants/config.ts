import { getEnv } from "@/lib/env";

export const API_URL =
  getEnv("API_URL", "NEXT_PUBLIC_API_URL") || "http://localhost:5000";
export const CDN_URL =
  getEnv("CDN_URL", "NEXT_PUBLIC_CDN_URL") || "http://localhost:5000";
/** Public origin of this site, used for canonical and share URLs. Falls back to the request's origin when unset. */
export const SITE_URL = getEnv("SITE_URL", "NEXT_PUBLIC_SITE_URL");

//MAPS
export const GOOGLE_MAPS_API_KEY = getEnv(
  "GOOGLE_MAPS_API_KEY",
  "NEXT_PUBLIC_GOOGLE_MAPS_API_KEY",
);
export const MAP_ID = getEnv("MAP_ID", "NEXT_PUBLIC_MAP_ID");

//constants
export const TOKEN_KEY = "authToken";
/** Header that lets a guest follow the one order they just placed. */
export const ORDER_TOKEN_HEADER = "x-order-token";
export const MAX_AGE = 30 * 24 * 60 * 60;

export const API_ENDPOINTS = {
  COMMERCE: {
    PERMISSIONS: (id: string) => `/api/commerce/${id}/permissions`,
    APPROVALS: (id: string) => `/api/commerce/${id}/approvals`,
    AVAILABILITY: (id: string) => `/api/commerce/${id}/availability`,
    FINANCE: (id: string) => `/api/commerce/${id}/finance`,
    BANK_ACCOUNT: (id: string) => `/api/commerce/${id}/bank-account`,
    PAYOUTS: (id: string) => `/api/commerce/${id}/payouts`,
    COUPONS: (id: string) => `/api/commerce/${id}/coupons`,
    COUPON_DELETE: (id: string, couponId: string) =>
      `/api/commerce/${id}/coupons/${couponId}`,
    REFUND: (id: string, order: string) =>
      `/api/commerce/${id}/orders/${order}/refunds`,
    DECIDE_REFUND_REQUEST: (id: string, refundRequestId: string) =>
      `/api/commerce/${id}/refund-requests/${refundRequestId}/decision`,
    DECISION: (id: string, order: string) =>
      `/api/commerce/${id}/orders/${order}/decision`,
    BLACKLIST: (id: string) => `/api/commerce/${id}/blacklist`,
    BLACKLIST_DELETE: (id: string, blacklistId: string) =>
      `/api/commerce/${id}/blacklist/${blacklistId}`,
  },
  REALTIME: {
    SOCKET: "/api/realtime/ws",
  },
  CONNECTIONS: {
    MAIL: (id: string) => `/api/connections/events/${id}/mail`,
    EMAIL: (id: string) => `/api/connections/events/${id}/email`,
    TEST_MAIL: (id: string) => `/api/connections/events/${id}/mail/test`,
    UPLOAD: "/api/connections/uploads",
    COMPLETE_UPLOAD: (id: string) => `/api/connections/uploads/${id}/complete`,
    FILE: (id: string) => `/api/connections/uploads/${id}`,
  },
  AUTH: {
    ME: "/api/auth/me",
    SESSIONS: "/api/auth/sessions",
    PASSWORD: "/api/auth/password",
    PASSWORD_CODE: "/api/auth/password/code",
    GOOGLE: "/api/auth/google",
  },
  USERS: {
    PROFILE: (username: string) => `/api/users/${encodeURIComponent(username)}`,
  },
  BACKEND: {
    AUTH: {
      PASSWORD: `${API_URL}/api/auth/password`,
      OTP_SEND: `${API_URL}/api/auth/otp/send`,
      OTP_VERIFY: `${API_URL}/api/auth/otp/verify`,
      GOOGLE: `${API_URL}/api/auth/google`,
    },
  },
  FRONTEND: {
    AUTH: {
      PASSWORD: "/api/auth/password",
      OTP_SEND: "/api/auth/otp/send",
      OTP_VERIFY: "/api/auth/otp/verify",
      LOGOUT: "/api/auth/logout",
      SESSION: "/api/auth/session",
    },
  },
  EVENTS: {
    ME: "/api/events/me",
    CREATE: "/api/events",
    GET_SIGNED_URL: "/api/events/upload/signed-url",
    UPDATE: (id: string) => `/api/events/${id}`,
    UPDATE_SLUG: (id: string) => `/api/events/${id}/slug`,
    GET: (id: string) => `/api/events/${id}`,
    GET_BY_SLUG: (slug: string) => `/api/events/slug/${slug}`,
    HOSTS: (id: string) => `/api/events/${id}/hosts`,
  },
  TICKET_TYPES: {
    CREATE: `/api/ticket-types`, // /api/ticket-types/:eventId
    GET_ALL: (eventId: string) => `/api/ticket-types/${eventId}`,
    UPDATE: (eventId: string, ticketTypeId: string) =>
      `/api/ticket-types/${eventId}/${ticketTypeId}`,
    DELETE: (eventId: string, ticketTypeId: string) =>
      `/api/ticket-types/${eventId}/${ticketTypeId}`,
    REORDER: (eventId: string) => `/api/ticket-types/${eventId}/reorder`,
  },
  FORMS: {
    CREATE: (eventId: string) => `/api/forms/${eventId}`,
    GET_ALL: (eventId: string) => `/api/forms/${eventId}`,
    REPLACE: (eventId: string) => `/api/forms/${eventId}`,
    UPDATE: (eventId: string, fieldId: string) =>
      `/api/forms/${eventId}/${fieldId}`,
    DELETE: (eventId: string, fieldId: string) =>
      `/api/forms/${eventId}/${fieldId}`,
    DELETE_PAGE: (eventId: string, pageNum: number) =>
      `/api/forms/${eventId}/pages/${pageNum}`,
  },
  TICKETS: {
    ME: "/api/tickets/me",
    EVENT_REGISTRATION: (eventId: string) =>
      `/api/tickets/event/${eventId}/registration`,
    GET: (ticketId: string) => `/api/tickets/${ticketId}`,
    TRANSFER: (ticketId: string) => `/api/tickets/${ticketId}/transfer`,
    ACCEPT_TRANSFER: (transferId: string) =>
      `/api/tickets/transfers/${transferId}/accept`,
    CANCEL_TRANSFER: (transferId: string) =>
      `/api/tickets/transfers/${transferId}/cancel`,
    CANCEL: (ticketId: string) => `/api/tickets/${ticketId}/cancel`,
    REQUEST_REFUND: (ticketId: string) =>
      `/api/tickets/${ticketId}/refund-request`,
  },
  TEMPLATES: {
    CREATE: (eventId: string) => `/api/templates/events/${eventId}`,
    GET_ALL: (eventId: string) => `/api/templates/events/${eventId}`,
    UPDATE: (templateId: string) => `/api/templates/${templateId}`,
    DELETE: (templateId: string) => `/api/templates/${templateId}`,
  },
  ORDERS: {
    QUOTE: "/api/orders/quote",
    GET: (id: string) => `/api/orders/${id}`,
    RESUME: (key: string) => `/api/orders/resume/${key}`,
    CANCEL: (id: string) => `/api/orders/${id}/cancel`,
    CREATE: `/api/orders`,
    CHECK_EMAIL: "/api/orders/check-email",
  },
  CHECK_IN: "/api/check-ins/scan",
  PAYMENTS: {
    VERIFY: `/api/payments/verify`,
    WEBHOOK: `/api/payments/webhook`,
  },
  TEAM: {
    ROLES_CREATE: (eventId: string) => `/api/teams/${eventId}/roles`,
    ROLES_GET: (eventId: string) => `/api/teams/${eventId}/roles`,
    ROLES_UPDATE: (eventId: string, roleId: string) =>
      `/api/teams/${eventId}/roles/${roleId}`,
    ROLES_DELETE: (eventId: string, roleId: string) =>
      `/api/teams/${eventId}/roles/${roleId}`,
    INVITATIONS_CREATE: (eventId: string) =>
      `/api/teams/${eventId}/invitations`,
    INVITATIONS_GET: (eventId: string) => `/api/teams/${eventId}/invitations`,
    INVITATION_REVOKE: (eventId: string, invitationId: string) =>
      `/api/teams/${eventId}/invitations/${invitationId}`,
    INVITATION_BY_TOKEN: (token: string) =>
      `/api/teams/invitations/${encodeURIComponent(token)}`,
    INVITATION_ACCEPT: (token: string) =>
      `/api/teams/invitations/${encodeURIComponent(token)}/accept`,
    MEMBERS_UPDATE: (eventId: string, memberId: string) =>
      `/api/teams/${eventId}/members/${memberId}`,
    MEMBERS_GET: (eventId: string) => `/api/teams/${eventId}/members`,
    MEMBERS_DELETE: (eventId: string, memberId: string) =>
      `/api/teams/${eventId}/members/${memberId}`,
  },
  ATTENDEES: {
    GET_ALL: (eventId: string) => `/api/attendees/${eventId}`,
    STATS: (eventId: string) => `/api/attendees/${eventId}/stats`,
    INSIGHTS: (eventId: string) => `/api/attendees/${eventId}/insights`,
    GET_BY_ID: (eventId: string, ticketId: string) =>
      `/api/attendees/${eventId}/${ticketId}`,
    FORM_RESPONSES: (eventId: string, ticketId: string) =>
      `/api/attendees/${eventId}/${ticketId}/form-responses`,
    TOGGLE_CHECKIN: (eventId: string, ticketId: string) =>
      `/api/attendees/${eventId}/${ticketId}/check-in`,
    CANCEL: (eventId: string, ticketId: string) =>
      `/api/attendees/${eventId}/${ticketId}/cancel`,
    MANUAL_REGISTER: (eventId: string) =>
      `/api/attendees/${eventId}/manual-register`,
    EXPORT: (eventId: string) => `/api/attendees/${eventId}/export`,
    CUSTOM_INSIGHTS: (eventId: string) =>
      `/api/attendees/${eventId}/custom-insights`,
  },
  EMAILS: {
    TEMPLATES: (eventId: string) => `/api/emails/events/${eventId}/templates`,
    TEMPLATE_BY_ID: (eventId: string, templateId: string) =>
      `/api/emails/events/${eventId}/templates/${templateId}`,
    RESET_TEMPLATE: (eventId: string, templateId: string) =>
      `/api/emails/events/${eventId}/templates/${templateId}/reset`,
    VARIABLES: (eventId: string) => `/api/emails/events/${eventId}/variables`,
    SEND_TEST: (eventId: string) => `/api/emails/events/${eventId}/send-test`,
    SEND_BATCH: (eventId: string) => `/api/emails/events/${eventId}/send-batch`,
    LOGS: (eventId: string) => `/api/emails/events/${eventId}/logs`,
    ANALYTICS: (eventId: string) => `/api/emails/events/${eventId}/analytics`,
    RESEND_LOG: (eventId: string, logId: string) =>
      `/api/emails/events/${eventId}/logs/${logId}/resend`,
  },
};

export interface ImageSrcOptions {
  width?: number;
  height?: number;
  ext?: "jpeg" | "webp";
  filter?: "tri" | "lanc" | "gauss" | "nearest";
}

export const getImageUrl = (filename: string, options?: ImageSrcOptions) => {
  if (!filename) return "";
  if (
    filename.startsWith("http://") ||
    filename.startsWith("https://") ||
    filename.startsWith("blob:") ||
    filename.startsWith("data:")
  ) {
    return filename;
  }
  const base = (CDN_URL || API_URL || "http://localhost:5000").replace(
    /\/$/,
    "",
  );

  const cleanFilename = filename.replace(/^\/+/, "");

  if (options?.width || options?.height || options?.ext || options?.filter) {
    const params: string[] = [];
    if (options?.width) params.push(`w=${options.width}`);
    if (options?.height) params.push(`h=${options.height}`);
    if (options?.ext) params.push(`ext=${options.ext}`);
    if (options?.filter) params.push(`filter=${options.filter}`);
    return `${base}/${cleanFilename}?${params.join("&")}`;
  }
  return `${base}/${cleanFilename}`;
};
