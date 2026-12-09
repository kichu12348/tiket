# Requirements Document

## Introduction

Attendees currently get a confirmation email that links to one ticket pass (`/passes/:ticketId`). That page shows a single QR code. It does not show the event details, the other tickets in the order, the registration answers, or what the attendee paid.

This feature adds an Event Info page at `/{eventSlug}/info`, modelled on the "registered" view in MakeMyPass and styled like the Lu.ma event page already used at `/{eventSlug}`. A signed-in attendee sees their registration status, event details, tickets, registration answers, and a payment receipt with transaction details and refunds. The default email templates are changed to link to this page instead of the ticket pass.

Assumptions:

- The URL uses the event slug (`/{eventSlug}/info`), matching the existing `/{eventSlug}` route. Event UUIDs are not used in public URLs.
- Access requires sign in. Guests who registered without logging in sign in with their email OTP, which is the existing behaviour for `/passes/:ticketId`.
- The payment section is a receipt with a tax breakdown. A legal GST tax invoice (invoice number, seller GSTIN) is out of scope because the platform stores neither.
- The pass page keeps transfer, cancel, and refund-request actions. The Event Info page links to it and does not duplicate them.

## Glossary

- **Info_Page**: The frontend page at `/{eventSlug}/info` that shows an attendee's registration for one event.
- **Registration_API**: The backend endpoint `GET /api/tickets/event/:eventId/registration` that returns the signed-in user's registration for one event.
- **Registration_Payload**: The JSON object returned by the Registration_API.
- **Attendee**: The signed-in user who owns at least one ticket for the event or who placed at least one order for the event.
- **Registration_Status**: One of `confirmed`, `pending_approval`, `declined`, `cancelled`, or `refund_pending`, derived by the Registration_API from the Attendee's orders and tickets.
- **Ticket_Entry**: One ticket owned by the Attendee, with its type, status, ticket code, check-in state, and registration answers.
- **Order_Receipt**: The payment record of one order placed by the Attendee, including line items, totals, transaction details, and refunds.
- **Paise**: Integer hundredths of a rupee. All money in the Registration_Payload is in Paise.
- **Email_Service**: The backend code that builds default email templates, interpolation variables, and queued order emails (`emailService.ts`, `notifications.service.ts`, `email.controller.ts`).
- **Info_URL**: The absolute URL `{FRONTEND_URL}/{eventSlug}/info`, exposed to email templates as `{{event.infoUrl}}`.
- **Pass_URL**: The existing absolute URL `{FRONTEND_URL}/passes/{ticketId}`, exposed as `{{event.passUrl}}`.
- **Registration_Card**: The existing card on `/{eventSlug}` that shows the registration call to action or the registered state.
- **Email_Editor**: The frontend email template editor under `app/edit/emails`.

## Requirements

### Requirement 1: Route and access

**User Story:** As an attendee, I want to open one link from my email and land on my registration, so that I do not need to find my ticket first.

#### Acceptance Criteria

1. WHEN a visitor opens `/{eventSlug}/info` and the slug matches an event, THE Info_Page SHALL render the event title, cover image, and date.
2. IF the slug does not match any event, THEN THE Info_Page SHALL show the existing not-found page.
3. IF the visitor is not signed in, THEN THE Info_Page SHALL show a sign-in prompt with a link to `/signin` whose redirect target is the current Info_Page path.
4. WHEN the visitor is signed in, THE Info_Page SHALL request the Registration_Payload for the event.
5. IF the Registration_API responds 404, THEN THE Info_Page SHALL show a "not registered" message with a link to `/{eventSlug}`.
6. WHERE the signed-in user is the event organizer or a team member, THE Info_Page SHALL show a "Manage Event" link instead of the "not registered" message when the Registration_API responds 404.
7. WHILE the Registration_Payload is loading, THE Info_Page SHALL show a skeleton placeholder.
8. IF the Registration_API fails with a status other than 401 or 404, THEN THE Info_Page SHALL show an error message and a retry button.

### Requirement 2: Registration API access control

**User Story:** As an attendee, I want my registration and payment data to be visible only to me, so that my details stay private.

#### Acceptance Criteria

1. THE Registration_API SHALL require a valid login JWT.
2. IF the request has no valid JWT, THEN THE Registration_API SHALL respond 401 with `{ "error": "string" }`.
3. THE Registration_API SHALL return only tickets whose owner is the requesting user for the requested event.
4. THE Registration_API SHALL return only orders placed by the requesting user for the requested event.
5. IF the requesting user owns no ticket and placed no order for the event, THEN THE Registration_API SHALL respond 404 with `{ "error": "string" }`.
6. THE Registration_API SHALL exclude orders whose registration status is `checkout` or `expired`.
7. THE Registration_API SHALL omit organizer net amounts, platform fee basis points, other attendees' data, and gateway credentials from the Registration_Payload.

### Requirement 3: Registration status

**User Story:** As an attendee, I want to see clearly whether I am in, waiting, or declined, so that I know what to do next.

#### Acceptance Criteria

1. THE Registration_API SHALL return a Registration_Status derived from the Attendee's orders and tickets.
2. WHEN any Ticket_Entry has status `active` or `used` and belongs to a confirmed order, THE Registration_API SHALL return Registration_Status `confirmed`.
3. WHEN no Ticket_Entry qualifies for `confirmed` and any order has registration status `pending_approval`, THE Registration_API SHALL return Registration_Status `pending_approval`.
4. WHEN the Registration_Status is `confirmed`, THE Info_Page SHALL show a confirmation banner.
5. WHEN the Registration_Status is `pending_approval`, THE Info_Page SHALL show a banner stating the registration awaits organizer approval and is not an entry pass.
6. WHEN the Registration_Status is `declined`, THE Info_Page SHALL show a declined banner.
7. WHEN the Registration_Status is `declined` and the order total is greater than zero, THE Info_Page SHALL state that the payment is being refunded.
8. WHEN the Registration_Status is `cancelled`, THE Info_Page SHALL show a cancelled banner.
9. WHEN the Registration_Status is `refund_pending`, THE Info_Page SHALL show a banner stating a refund is in progress.

### Requirement 4: Event details

**User Story:** As an attendee, I want the event details on the same page, so that I can check when and where it is.

#### Acceptance Criteria

1. THE Info_Page SHALL show the event title, cover image, start and end date and time in the event timezone, and the event description sanitized with `isomorphic-dompurify`.
2. THE Info_Page SHALL show the existing Hosted By section for the event.
3. THE Info_Page SHALL show "Add to Google Calendar" and ".ics download" actions using the existing calendar helpers.
4. THE Info_Page SHALL apply the event brand theme and font used by `/{eventSlug}`.
5. WHILE the Registration_Status is `confirmed`, THE Registration_API SHALL return the full location details, including address and meeting link.
6. WHILE the Registration_Status is not `confirmed`, THE Registration_API SHALL return the location without venue name, address, or meeting link.
7. WHERE the event location type is `online` or `hybrid` and the Registration_Payload contains a meeting link, THE Info_Page SHALL show a "Join online" link to that meeting link.
8. WHERE the Registration_Payload contains a venue address, THE Info_Page SHALL show the address with a link to the map.

### Requirement 5: Tickets

**User Story:** As an attendee, I want to see every ticket I hold with its status, so that I can open the right pass.

#### Acceptance Criteria

1. THE Info_Page SHALL list every Ticket_Entry with its ticket type name, ticket code, holder name, and status label.
2. WHEN a Ticket_Entry has status `active` or `used`, THE Info_Page SHALL show a "View pass" link to `/passes/{ticketId}`.
3. WHEN a Ticket_Entry has status `pending_approval`, `cancelled`, or `refunded`, THE Info_Page SHALL NOT show a "View pass" link for it.
4. WHEN a Ticket_Entry has a check-in record, THE Info_Page SHALL show the latest check-in date and time in the event timezone.
5. WHEN a Ticket_Entry has a pending outgoing transfer, THE Info_Page SHALL show the recipient email and a "Transfer pending" label.
6. WHEN a Ticket_Entry has a refund request, THE Info_Page SHALL show the refund request status and amount.
7. THE Registration_API SHALL return each Ticket_Entry's order identifier so the Info_Page can group tickets by order.

### Requirement 6: Registration answers

**User Story:** As an attendee, I want to review what I submitted at registration, so that I can confirm it was recorded correctly.

#### Acceptance Criteria

1. THE Registration_API SHALL return the registration form responses for each Ticket_Entry as label and value pairs.
2. THE Info_Page SHALL show each Ticket_Entry's registration answers under that ticket.
3. IF a response value is null or empty, THEN THE Info_Page SHALL omit that question.
4. IF a Ticket_Entry has no non-empty answers, THEN THE Info_Page SHALL omit the answers block for it.

### Requirement 7: Payment and receipt

**User Story:** As an attendee, I want to see what I paid and how, so that I can keep a record and raise a refund question with proof.

#### Acceptance Criteria

1. THE Registration_API SHALL return one Order_Receipt per order placed by the Attendee, ordered newest first.
2. THE Info_Page SHALL show for each Order_Receipt the order reference, order date, and payment status.
3. WHERE the order has a payment identifier, THE Info_Page SHALL show the payment provider name and the transaction identifier.
4. WHERE the order has a captured payment attempt, THE Info_Page SHALL show the payment date and time.
5. THE Registration_API SHALL build each Order_Receipt line item from the stored order item snapshot and SHALL NOT recompute prices from the current ticket type.
6. THE Info_Page SHALL show for each line item the ticket price, discount, GST, platform fee, GST on platform fee, and payment processing fee, omitting rows whose amount is zero.
7. WHEN an order item has `passFeeToCustomer` equal to false, THE Registration_API SHALL return zero for its platform fee, GST on platform fee, and payment processing fee.
8. THE Registration_API SHALL return Order_Receipt totals for subtotal, discount, tax, fees, total paid, refunded amount, and net paid, so that total paid equals subtotal minus discount plus tax plus fees.
9. WHERE the order used a coupon, THE Info_Page SHALL show the coupon code.
10. WHEN the order total is zero, THE Info_Page SHALL show "Free registration" and SHALL NOT show payment provider or transaction rows.
11. WHERE refunds exist for the order, THE Info_Page SHALL list each refund with its amount, status, date, and provider refund identifier.
12. THE Registration_API SHALL omit refund reasons and internal command keys from refund entries.
13. THE Info_Page SHALL format Paise as Indian rupees with two decimals.
14. WHEN the Attendee activates "Download receipt", THE Info_Page SHALL open the browser print dialog with a print stylesheet that shows only that Order_Receipt.
15. THE Info_Page SHALL label the document "Receipt" and SHALL NOT label it "Tax Invoice".

### Requirement 8: Default email templates

**User Story:** As an organizer, I want default emails to send attendees to their registration page, so that they see everything in one place.

#### Acceptance Criteria

1. THE Email_Service SHALL expose the interpolation variable `{{event.infoUrl}}` whose value is the Info_URL for the event.
2. THE Email_Service SHALL populate `{{event.infoUrl}}` in confirmation, check-in, and sample preview emails.
3. THE Email_Service SHALL keep `{{event.passUrl}}` resolving to the Pass_URL so that saved custom templates continue to work.
4. THE Email_Service SHALL use `{{event.infoUrl}}` as the button link in the default confirmation template.
5. THE Email_Service SHALL label the default confirmation template button "View Your Registration".
6. WHEN a pending-approval or declined order email is queued, THE Email_Service SHALL link to the Info_URL instead of a Pass_URL.
7. THE Email_Service SHALL list `{{event.infoUrl}}` as an available variable with the label "Registration Page URL" in the variable picker data.
8. THE Email_Editor SHALL use `{{event.infoUrl}}` as the default URL for newly inserted call-to-action buttons.
9. WHERE a template was saved before this change, THE Email_Service SHALL leave its stored body unchanged.

### Requirement 9: Entry points from the event page

**User Story:** As an attendee, I want to reach my registration page from the event page, so that I am not dependent on the email.

#### Acceptance Criteria

1. WHILE the Registration_Card shows a registered state and the user is signed in, THE Registration_Card SHALL show a "View Registration" link to `/{eventSlug}/info`.
2. WHILE the Registration_Card shows a registered state and the user is not signed in, THE Registration_Card SHALL set the sign-in redirect target to `/{eventSlug}/info`.
3. THE Registration_Card SHALL keep the existing "View Entry Pass" link for confirmed registrations.

### Requirement 10: Design and architecture conformance

**User Story:** As a maintainer, I want the page to follow the repository rules, so that it stays consistent and testable.

#### Acceptance Criteria

1. THE Info_Page SHALL use dark glassmorphic cards with `border: none`, translucent backgrounds, and backdrop blur.
2. THE Info_Page SHALL use colors only from CSS variables defined in `app/globals.css`.
3. THE Info_Page SHALL render its components without fetching, business logic, or payload shaping, with data supplied by a hook.
4. THE Info_Page SHALL call the Registration_API only through a wrapper in `api/` that uses `API_ENDPOINTS` from `constants/config.ts`.
5. THE Info_Page SHALL render a single-column layout below 768px viewport width and a two-column layout at or above 768px.
6. THE Info_Page SHALL expose each section as a labelled landmark region for assistive technology.
7. THE Registration_API SHALL bind its route to a Fastify JSON schema in `src/_schemas/` covering params and responses.
