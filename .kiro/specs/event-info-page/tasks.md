# Implementation Plan: Event Info Page

## Overview

Add `GET /api/tickets/event/:eventId/registration`, the `/{eventSlug}/info` page, and the `{{event.infoUrl}}` email variable. The language is TypeScript. Commands use only `bun` and `bunx`. Order: backend endpoint, email changes, frontend data layer, page UI, entry points, then the quality gate from the repo root (`bun run typecheck`, `bun run lint`, `bun run test`). No database migration is needed because no table changes.

## Tasks

- [x] 1. Backend registration endpoint
  - [x] 1.1 Add the JSON schema in `tiket-backend/src/_schemas/ticket.schema.ts`
    - Export `getEventRegistrationSchema` with params `eventId` and responses 200, 401, 404, 500
    - Response mirrors `EventRegistrationResponse` in the design; money fields are `integer`; nullable fields use `["string", "null"]`
    - Plain JSON Schema only, no new validation library
    - _Requirements: 10.7_

  - [x] 1.2 Create `tiket-backend/src/services/registration-info.service.ts`
    - Export the payload types, `loadRegistrationRows(eventId, userId)`, and the pure `buildRegistrationPayload(rows)`
    - Query tickets owned by the user, orders placed by the user (excluding `checkout` and `expired`), `order_items`, coupon code, latest captured `payment_attempts`, `refunds`, latest `check_ins`, latest `refund_requests`, pending outgoing `ticket_transfers`, and registration `form_responses` with field labels
    - Implement `deriveRegistrationStatus` with the precedence in the design and `redactLocation` for non-confirmed status
    - Build line items from `order_items` snapshots; zero platform fee, fee GST, and gateway fee when `passFeeToCustomer` is false
    - Compute totals and count only `processed` refunds in `refundedPaise`; drop empty responses; omit refund reasons, `organizerNetPaise`, `platformFeeBps`, and `pricingPolicy`
    - _Requirements: 2.3, 2.4, 2.6, 2.7, 3.1, 3.2, 3.3, 4.5, 4.6, 5.1, 5.4, 5.5, 5.6, 5.7, 6.1, 7.1, 7.3, 7.4, 7.5, 7.7, 7.8, 7.9, 7.11, 7.12_

  - [x] 1.3 Add the controller and route
    - Add `getEventRegistration` to `ticket.controller.ts`: `jwtVerify`, call the service, respond 404 `{ error: "You are not registered for this event." }` when there are no tickets and no orders
    - Register `fastify.get("/event/:eventId/registration", getEventRegistrationSchema, getEventRegistration)` in `ticket.routes.ts`
    - Use `handleControllerError` for failures
    - _Requirements: 2.1, 2.2, 2.5, 10.7_

  - [x] 1.4 Write unit tests for the builder in `tiket-backend/tests/registration-info.test.ts`
    - Status precedence for each branch
    - Location redaction for each non-confirmed status
    - Fee fields zeroed when `passFeeToCustomer` is false
    - Total equals subtotal minus discount plus tax plus fees for free, discounted, and fee-absorbed items
    - Only `processed` refunds count in `refundedPaise`; empty responses dropped; forbidden fields absent
    - _Requirements: 3.2, 3.3, 4.6, 6.3, 7.7, 7.8, 7.12, 2.7_

  - [x] 1.5 Write route tests in `tiket-backend/tests/event-registration.route.test.ts`
    - 401 without JWT; 404 for a user with no registration
    - User A cannot read user B's tickets or orders for the same event
    - A guest-created account sees its order after sign in
    - `pending_approval` response has a redacted location
    - _Requirements: 2.2, 2.3, 2.4, 2.5, 4.6_

- [x] 2. Checkpoint: backend endpoint
  - Run `bun test` in `tiket-backend` and confirm tasks 1.4 and 1.5 pass; ask the user if questions arise.

- [x] 3. Email default templates and variable
  - [x] 3.1 Add `infoUrl` to the backend interpolation and default template
    - `emailService.ts`: add `infoUrl?: string` to `InterpolationData.event`; change the default confirmation `buttonBlock` href to `{{event.infoUrl}}` and its label to "View Your Registration" (both the attr and the text node)
    - `emailJsonCompiler.ts`: map `event.infoUrl` into the flat variables map; change the missing-href fallback to `{{event.infoUrl}}`
    - Leave `{{event.passUrl}}` handling untouched
    - _Requirements: 8.1, 8.3, 8.4, 8.5, 8.9_

  - [x] 3.2 Populate `infoUrl` in `notifications.service.ts`
    - Set `infoUrl: ${origin}/${event.slug}/info` in the confirmation and check-in interpolation data
    - Pending and declined bodies: replace the per-ticket `/passes/` links with a single "View registration" link to the Info_URL
    - _Requirements: 8.2, 8.3, 8.6_

  - [x] 3.3 Update `email.controller.ts`
    - Add the variable entry `{{event.infoUrl}}`, label "Registration Page URL", with a sample Info_URL
    - Add `infoUrl` to the preview sample data and to the bulk-send interpolation
    - _Requirements: 8.2, 8.7_

  - [x] 3.4 Extend backend email tests
    - `tests/email.test.ts` and `tests/email-json-compiler.test.ts`: default confirmation button href is `{{event.infoUrl}}` with the new label; both `{{event.infoUrl}}` and `{{event.passUrl}}` interpolate; a stored template using `{{event.passUrl}}` still renders the pass URL; the `DEFAULT_TEMPLATES` count and types test still passes
    - Add a notifications test: pending and declined bodies contain the Info_URL exactly once
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.9_

  - [x] 3.5 Update the frontend email editor defaults
    - `app/edit/emails/components/EmailPaperCanvas/hooks/useEmailModals.ts`, `EmailRichEditor/index.tsx`, and the `buttonBlock` extension in `EmailPaperCanvas/extensions/index.ts`: default URL becomes `{{event.infoUrl}}`
    - `tiket-frontend/utils/emailJsonCompiler.ts`: add `event.infoUrl` to the variable map and fallback
    - Update the editor and serializer tests that assert the default href; tests that pass an explicit `{{event.passUrl}}` stay unchanged
    - _Requirements: 8.8_

- [x] 4. Frontend data layer
  - [x] 4.1 Add types, endpoint, and API wrapper
    - `tiket-frontend/types/registration.ts`: the interfaces from the design's Data Models
    - `constants/config.ts`: `API_ENDPOINTS.TICKETS.EVENT_REGISTRATION(eventId)` returning `/api/tickets/event/${eventId}/registration`
    - `api/tickets.ts`: `getEventRegistration(eventId)` using the shared axios instance
    - _Requirements: 10.4_

  - [x] 4.2 Create `hooks/useEventRegistration.ts` with tests
    - Returns `{ data, isLoading, error, statusCode, refetch }`; makes no request when not signed in; maps failures with `getErrorStatus` and `getErrorMessage`
    - Tests in `hooks/__tests__/useEventRegistration.test.ts`: signed out makes no call, 200, 404, 500 then refetch
    - _Requirements: 1.4, 1.5, 1.7, 1.8, 10.3_

- [x] 5. Info page UI
  - [x] 5.1 Add the route and loader
    - `app/[eventSlug]/api/eventPageServer.ts`: add `fetchEventInfoData` returning `{ event, user }` without availability
    - `app/routes/$eventSlug.info.tsx`: `createFileRoute("/$eventSlug/info")`, loader throws `notFound()` when the event is missing, `ssr: true`
    - Regenerate `app/routeTree.gen.ts` by running the frontend build or dev route generator with `bun`, and commit the generated file
    - _Requirements: 1.1, 1.2_

  - [x] 5.2 Add pure helpers with tests
    - In `app/[eventSlug]/info/functions/`: `getStatusCopy.ts`, `buildReceiptRows.ts` (drops zero rows), `getTicketStatusLabel.ts`
    - Receipt `printReceipt.ts` lives in `components/ReceiptSection/functions/` (sets `data-print-target`, calls `window.print`, clears on `afterprint`)
    - Tests in `info/__tests__/functions.test.ts`
    - _Requirements: 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 7.6, 7.13, 7.14_

  - [x] 5.3 Build `StatusBanner` and `EventDetails`
    - `StatusBanner`: copy per status, refund note for a paid declined order
    - `EventDetails`: date and time in the event timezone, location with map link when an address exists, "Join online" link when a meeting link exists, Google Calendar and .ics actions using `buildGoogleCalendarUrl` and `buildIcsContent`
    - Each in `PascalCase/index.tsx` with a `.module.css`, colors from CSS variables only
    - _Requirements: 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.1, 4.3, 4.7, 4.8, 10.1, 10.2, 10.6_

  - [x] 5.4 Build `TicketList`, `TicketCard`, and `RegistrationAnswers`
    - Ticket type, code, holder, status chip, "View pass" link only for `active` and `used`, latest check-in time, "Transfer pending" with recipient email, refund request chip
    - Answers block omitted when there are no non-empty answers
    - Sub-components under `components/`, helpers under `functions/`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.2, 6.3, 6.4, 10.1, 10.2, 10.6_

  - [x] 5.5 Build `ReceiptSection`, `OrderReceipt`, `LineItemRows`, and `RefundList`
    - Order reference, date, payment status, provider, transaction id, paid time, coupon code, line items, totals, refunds, net paid
    - "Free registration" for zero-total orders with no provider or transaction rows
    - Heading "Receipt"; "Download receipt" button per order; print stylesheet shows only the target receipt
    - Amounts through `formatMoney` from `lib/money.ts`
    - _Requirements: 7.2, 7.3, 7.4, 7.6, 7.8, 7.9, 7.10, 7.11, 7.13, 7.14, 7.15, 10.1, 10.2, 10.6_

  - [x] 5.6 Compose `page.tsx`, `InfoStates`, and `InfoPage.module.css`
    - `InfoStates`: `Skeleton`, `SignInPrompt` (link to `/signin` with redirect to the current path), `NotRegistered`, host "Manage Event" link, `LoadError` with retry
    - Two columns at 768px and wider, one column below; brand theme through `generateBrandTheme`; reuse `HostedBy`, `CoverGlow`, and sanitized About via `isomorphic-dompurify`
    - Back link uses `<ChevronLeft size={18} />` from `lucide-react`
    - Page uses the hook only, no `api/` import
    - _Requirements: 1.1, 1.3, 1.5, 1.6, 1.7, 1.8, 4.1, 4.2, 4.4, 10.1, 10.2, 10.3, 10.5, 10.6_

  - [x] 5.7 Write page and component tests in `app/[eventSlug]/info/__tests__/`
    - Page states: skeleton, signed out (redirect value), not registered, host Manage Event, error and retry, loaded
    - `StatusBanner` per status; `TicketCard` pass-link rules, check-in, transfer, refund chip
    - `OrderReceipt`: zero rows hidden, free order, coupon, refunds and net paid, "Receipt" label and no "Tax Invoice"
    - Location: address and join link shown only when present in the payload
    - _Requirements: 1.3, 1.5, 1.6, 1.7, 1.8, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.7, 4.8, 5.2, 5.3, 5.4, 5.5, 5.6, 6.3, 6.4, 7.6, 7.10, 7.15_

- [x] 6. Entry points on the event page
  - In `RegistrationCard/index.tsx`, add a "View Registration" `Link` to `/$eventSlug/info` for signed-in registered users, keep "View Entry Pass", and set `signInRedirect` to `/${event.slug}/info`
  - Update `RegistrationCard/__tests__/RegistrationCard.test.tsx`: new link href, the existing `/passes/tkt-9` assertion unchanged, signed-out redirect value
  - _Requirements: 9.1, 9.2, 9.3_

- [x] 7. Final checkpoint: quality gate
  - From the repo root run `bun run typecheck`, `bun run lint`, and `bun run test`; all three must exit 0
  - Ask the user if questions arise

## Notes

- Tests are required for every new or changed feature, per `AGENTS.md`. No task is optional.
- Existing saved email templates keep `{{event.passUrl}}`; only defaults and editor defaults change.
- Transfer, cancel, and refund-request actions stay on the pass page.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "3.1", "3.5", "4.1"] },
    { "id": 1, "tasks": ["1.3", "1.4", "3.2", "3.3", "4.2", "5.2"] },
    { "id": 2, "tasks": ["1.5", "3.4", "5.1", "5.3", "5.4", "5.5"] },
    { "id": 3, "tasks": ["2", "5.6", "6"] },
    { "id": 4, "tasks": ["5.7"] },
    { "id": 5, "tasks": ["7"] }
  ]
}
```
