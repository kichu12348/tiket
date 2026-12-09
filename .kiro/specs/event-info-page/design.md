# Design Document

## Overview

The Event Info page lives at `/{eventSlug}/info`. It shows one attendee's registration for one event: status, event details, tickets, registration answers, and a payment receipt. It reuses the visual language of `/{eventSlug}` (two columns, poster on the left, brand theme and font, glass cards).

Key decisions:

1. **One new read endpoint, `GET /api/tickets/event/:eventId/registration`.** The existing `GET /api/tickets/:ticketId` returns one ticket and a bare order total. A new endpoint avoids N requests and lets the server assemble the receipt from `order_items` snapshots. It sits in `ticket.routes.ts` because all routes there already require a JWT.
2. **Server-side assembly in `registration-info.service.ts`.** The handler stays thin. The service has a pure builder (`buildRegistrationPayload`) that takes already-fetched rows, so the money and status rules are unit-testable without a database.
3. **Integer paise end to end.** The payload carries paise. The frontend formats with the existing `formatMoney` in `lib/money.ts`.
4. **Location is gated by status.** The public event payload already hides the address ("Register to See Address"). The Registration_API returns address and meeting link only when the status is `confirmed`, so a pending or declined user cannot read them.
5. **Page chrome from a lightweight loader, registration data from a hook.** The route loader reuses `getEventBySlug` and `getMe` for SSR (title, cover, theme, `isAssociated`). The registration payload is fetched client-side by a hook, the same way the pass page loads its ticket.
6. **Email links.** A new variable `{{event.infoUrl}}` is added. `{{event.passUrl}}` keeps its meaning so templates organizers already saved do not change. Only defaults move to the new variable.
7. **Receipt, not tax invoice.** The platform stores no invoice number or seller GSTIN, so the document is labelled "Receipt" with a tax breakdown. Printing uses `window.print()` with a print stylesheet. No PDF library is added.
8. **No property-based tests.** The behaviour is mapping, access control, and UI rendering. Example-based and integration tests fit better. The one arithmetic invariant (total equals parts) is enforced by a database check constraint and covered by example tests.

## Architecture

```mermaid
flowchart LR
  Email[Confirmation email] -->|"{{event.infoUrl}}"| Route["/$eventSlug/info route"]
  Card[RegistrationCard] -->|View Registration| Route
  Route -->|SSR loader| EventApi[getEventBySlug + getMe]
  Route --> Page[InfoPage]
  Page --> Hook[useEventRegistration]
  Hook --> Api["api/tickets.getEventRegistration"]
  Api -->|JWT| Ctl[ticket.controller.getEventRegistration]
  Ctl --> Svc[registration-info.service]
  Svc --> DB[(orders, order_items, tickets,<br/>payment_attempts, refunds,<br/>refund_requests, check_ins,<br/>form_responses, ticket_transfers)]
  Page --> PassLink["/passes/$ticketId"]
```

Request flow for an attendee who opens the email link:

```mermaid
sequenceDiagram
  participant U as Attendee
  participant P as InfoPage
  participant H as useEventRegistration
  participant A as Registration_API
  U->>P: open /slug/info
  alt not signed in
    P-->>U: sign-in prompt (redirect=/slug/info)
  else signed in
    P->>H: eventId
    H->>A: GET /api/tickets/event/:eventId/registration
    alt 200
      A-->>H: Registration_Payload
      H-->>P: data
    else 404
      A-->>H: error
      H-->>P: notRegistered
    end
  end
```

## Components and Interfaces

### Backend

| File                                        | Change                                                                                                                                                                 |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/_schemas/ticket.schema.ts`             | Add `getEventRegistrationSchema` (params `eventId`, response 200/401/404/500). Plain JSON Schema.                                                                      |
| `src/routes/ticket.routes.ts`               | Register `fastify.get("/event/:eventId/registration", getEventRegistrationSchema, getEventRegistration)`. Two path segments, so it does not collide with `/:ticketId`. |
| `src/controllers/ticket.controller.ts`      | Add `getEventRegistration`: `jwtVerify`, call the service, map "none found" to 404.                                                                                    |
| `src/services/registration-info.service.ts` | New. `loadRegistrationRows(eventId, userId)` runs the queries. `buildRegistrationPayload(rows)` is pure.                                                               |
| `src/utils/emailService.ts`                 | Add `infoUrl` to `InterpolationData.event`. Default confirmation button uses `{{event.infoUrl}}`, label "View Your Registration".                                      |
| `src/utils/emailJsonCompiler.ts`            | Map `event.infoUrl` into the flat variables map. Fallback href for a button with no `href` becomes `{{event.infoUrl}}`.                                                |
| `src/services/notifications.service.ts`     | Set `infoUrl` in confirmation and check-in interpolation data. Pending and declined bodies link to the Info_URL once, not once per ticket.                             |
| `src/controllers/email.controller.ts`       | Add the `{{event.infoUrl}}` variable entry, the preview sample value, and the bulk-send value.                                                                         |

Queries in `loadRegistrationRows` (all filtered by `eventId` and the requesting `userId`):

- `tickets` joined with `ticket_types` (type name) and `orders`, where `tickets.user_id = me`.
- `orders` where `orders.user_id = me`, `registration_status NOT IN ('checkout','expired')`, with `order_items`, the coupon code, the latest captured `payment_attempts` row, and all `refunds`.
- Latest `check_ins` row per ticket, latest `refund_requests` row per ticket, pending outgoing `ticket_transfers` with the recipient email, and `form_responses` plus the registration form field labels.
- `events` row for `locationType`, `locationDetails`, and `organizationId`.

Status derivation (`deriveRegistrationStatus`), first match wins:

1. Any ticket `active` or `used` on an order with `registration_status = 'confirmed'`: `confirmed`.
2. Any order `pending_approval`: `pending_approval`.
3. Any order `refund_pending`: `refund_pending`.
4. Any order `declined`: `declined`.
5. Otherwise: `cancelled`.

Location redaction (`redactLocation`): when the status is not `confirmed`, drop `name`, `address`, `link`, `placeId`, `lat`, `lng`. Keep `city`, `state`, `country`.

### Frontend

```
app/routes/$eventSlug.info.tsx            route, loader, ssr
app/[eventSlug]/info/
  page.tsx                                composes sections, no logic
  InfoPage.module.css
  components/
    StatusBanner/                         status copy + icon
    EventDetails/                         date, location, join link, calendar buttons
    TicketList/ (+ components/TicketCard) ticket rows, pass link, check-in, transfer, refund chip
    RegistrationAnswers/                  label/value list
    ReceiptSection/ (+ components/OrderReceipt, components/LineItemRows, components/RefundList)
    InfoStates/                           SignInPrompt, NotRegistered, LoadError, Skeleton
  functions/
    getStatusCopy.ts                      status -> title, text, icon key
    buildReceiptRows.ts                   line item -> visible rows (drops zero amounts)
    getTicketStatusLabel.ts
  __tests__/
hooks/useEventRegistration.ts             fetch, retry, state machine
api/tickets.ts                            + getEventRegistration
constants/config.ts                       + API_ENDPOINTS.TICKETS.EVENT_REGISTRATION(eventId)
types/registration.ts                     payload types
```

`useEventRegistration(eventId, isSignedIn)` returns `{ data, isLoading, error, statusCode, refetch }`. It skips the request when the user is not signed in. The page maps `statusCode` 404 to the not-registered state.

Reused: `HostedBy`, `CoverGlow`, `generateBrandTheme`, `formatEventDates`, `buildGoogleCalendarUrl`, `buildIcsContent`, `EventLocation` styling patterns, `formatMoney`, `getImageUrl`, `DOMPurify`.

Entry points:

- `RegistrationCard`: add a secondary "View Registration" `Link` to `/$eventSlug/info` next to "View Entry Pass". `signInRedirect` becomes `/${event.slug}/info`.
- Email editor defaults: `useEmailModals.ts`, `EmailRichEditor/index.tsx`, and the `buttonBlock` extension default href change to `{{event.infoUrl}}`. The frontend `utils/emailJsonCompiler.ts` gets `event.infoUrl` in its variable map and fallback.

Page layout (two columns at 768px and wider):

- Left: poster with `CoverGlow`, Hosted By, social links.
- Right: status banner, title, date and location, calendar buttons, Tickets, Registration answers (inside each ticket card), Payment and receipt, About.
- Print: `@media print` hides everything except the receipt that has `data-print-target="true"`. The "Download receipt" button sets that attribute on one receipt, calls `window.print()`, and clears it on `afterprint`. That handler lives in `ReceiptSection/functions/printReceipt.ts`.

## Data Models

```ts
type RegistrationStatus =
  | "confirmed"
  | "pending_approval"
  | "declined"
  | "cancelled"
  | "refund_pending";

interface RegistrationLocation {
  type: "online" | "offline" | "hybrid";
  details: {
    name?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    country?: string | null;
    link?: string | null;
    placeId?: string | null;
    lat?: number | null;
    lng?: number | null;
  } | null;
}

interface RegistrationTicket {
  id: string;
  orderId: string;
  ticketTypeName: string;
  code: string; // tickets.qr_code
  holderName: string;
  status:
    | "pending"
    | "pending_approval"
    | "active"
    | "used"
    | "refunded"
    | "cancelled"
    | "transferred";
  checkedInAt: string | null; // ISO, latest check-in
  pendingTransferTo: string | null; // recipient email
  refundRequest: {
    id: string;
    status: "pending" | "approved" | "rejected" | "processed";
    amountPaise: number;
    createdAt: string;
  } | null;
  responses: { fieldId: string; label: string; value: string }[]; // empty values removed
}

interface ReceiptLineItem {
  ticketId: string;
  name: string; // order_items.name snapshot
  unitPricePaise: number;
  discountPaise: number;
  taxPaise: number; // ticket GST
  platformFeePaise: number; // 0 when passFeeToCustomer is false
  feeTaxPaise: number; // 0 when passFeeToCustomer is false
  gatewayFeePaise: number; // 0 when passFeeToCustomer is false
  totalPaise: number;
}

interface ReceiptRefund {
  id: string;
  amountPaise: number;
  status: "requested" | "processing" | "uncertain" | "processed" | "failed";
  createdAt: string;
  providerRefundId: string | null;
}

interface RegistrationOrder {
  id: string;
  reference: string; // first 8 chars of id, uppercase
  createdAt: string;
  registrationStatus:
    | "confirmed"
    | "pending_approval"
    | "declined"
    | "cancelled"
    | "refund_pending";
  paymentStatus:
    | "pending"
    | "success"
    | "failed"
    | "refunded"
    | "partially_refunded";
  isFree: boolean;
  currency: string;
  paymentProvider: string | null;
  transactionId: string | null; // orders.payment_id
  paidAt: string | null; // captured payment_attempts.created_at
  couponCode: string | null;
  items: ReceiptLineItem[];
  totals: {
    subtotalPaise: number; // sum unitPricePaise
    discountPaise: number;
    taxPaise: number;
    feesPaise: number; // platform + feeTax + gateway
    totalPaise: number; // = subtotal - discount + tax + fees
    refundedPaise: number; // sum of processed refunds
    netPaidPaise: number; // totalPaise - refundedPaise when paid, else 0
  };
  refunds: ReceiptRefund[];
}

interface EventRegistrationResponse {
  eventId: string;
  status: RegistrationStatus;
  location: RegistrationLocation; // redacted unless status is "confirmed"
  tickets: RegistrationTicket[];
  orders: RegistrationOrder[]; // newest first
}
```

Fields intentionally not in the payload: `organizerNetPaise`, `platformFeeBps`, `requestHash`, `idempotencyKey`, `pricingPolicy`, `paymentIntentId`, refund `reason` and `commandKey`, other users' tickets.

`ticket.schema.ts` response schema mirrors these types. Money fields are `integer`. Nullable fields use `type: ["string", "null"]`, matching the existing schemas.

## Error Handling

| Condition                                | Backend                                                   | Frontend                                                  |
| ---------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------- |
| No or invalid JWT                        | 401 `{ error }`                                           | Sign-in prompt with redirect                              |
| No tickets and no orders for the event   | 404 `{ error: "You are not registered for this event." }` | Not-registered state, or "Manage Event" for host/team     |
| Unknown event id                         | 404 `{ error: "Event not found." }`                       | Same as above                                             |
| Database failure                         | `handleControllerError` -> 500 `{ error }`                | Error card with retry                                     |
| Slug not found                           | n/a                                                       | Route loader throws `notFound()`                          |
| Refund still `processing` or `uncertain` | Returned as is                                            | Shown as "Processing" and not counted in `refundedPaise`  |
| Order paid but ticket cancelled          | Order and ticket both returned                            | Ticket shows "Cancelled", receipt still lists the payment |

## Testing Strategy

Property-based testing is not used. See decision 8.

Backend (`bun test`, `tiket-backend/tests/`):

- `registration-info.test.ts` (unit, pure builder): status precedence for every branch; location redaction; fee fields zeroed when `passFeeToCustomer` is false; `totalPaise` equals subtotal minus discount plus tax plus fees for free, discounted, and fee-absorbed items; `refundedPaise` counts only `processed` refunds; empty and null responses dropped; forbidden fields absent.
- `event-registration.route.test.ts` (integration, following existing route tests): 401 without JWT; 404 for a user with no registration; user A cannot see user B's tickets or orders for the same event; guest-created account sees its order after sign in; redacted location for `pending_approval`.
- Email tests extend `email.test.ts` and `email-json-compiler.test.ts`: the default confirmation button href is `{{event.infoUrl}}`; `{{event.infoUrl}}` and `{{event.passUrl}}` both interpolate; a template saved with `{{event.passUrl}}` still renders the pass URL; pending and declined bodies contain the Info_URL once.

Frontend (`bun test`, React Testing Library with Happy DOM, `app/[eventSlug]/info/__tests__/`):

- Page states: skeleton, signed out (redirect link value), not registered, host "Manage Event", error with retry, loaded.
- `StatusBanner` copy for each status, including the refund note for a paid declined order.
- `TicketCard`: pass link present only for `active` and `used`; check-in time; transfer pending; refund request chip; answers omitted when empty.
- `OrderReceipt`: zero rows hidden; free order shows "Free registration" and no transaction rows; coupon code; refunds list and net paid; "Receipt" label and no "Tax Invoice".
- `printReceipt`: sets and clears the print target and calls `window.print`.
- `useEventRegistration`: no request when signed out; 404 maps to `statusCode` 404; refetch.
- `RegistrationCard`: new "View Registration" link; existing "View Entry Pass" test still passes; signed-out redirect value.
- Email editor default CTA URL tests updated for `{{event.infoUrl}}`.

Quality gate from the repo root: `bun run typecheck`, `bun run lint`, `bun run test`.
