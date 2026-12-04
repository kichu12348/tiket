# Requirements Document

## Introduction

This feature replaces the standalone public registration route (`/$eventSlug/form`) with a Lu.ma-style registration modal rendered through `createPortal(..., document.body)` from `RegistrationCard` on the public event page (`/$eventSlug`). Everything on the event page outside `RegistrationCard` stays server-rendered with no client-side data fetching. The modal covers ticket switching, live server pricing through `quoteOrder`, coupons, dynamic multi-page form fields, inline guest email OTP verification, Razorpay payment and a confirmation view, with no page navigation or reload. The old `form/` directory and route are deleted after the shared field renderers and form utilities move under `RegistrationModal/`. No backwards-compatibility shims are kept. Backend routes and controllers are out of scope.

### Verified signatures (source of truth for design)

These were read from the codebase before writing this document. Requirements below rely only on these APIs.

- `useOrderQuote({ enabled, eventId, ticketTypeId: string | null, formResponses?, initialCouponCode? })` in `tiket-frontend/hooks/useOrderQuote.ts` returns `{ quote: Quote | null, isLoading, quoteError, couponCode, setCouponCode, appliedCode, appliedCoupon, couponError, applyCoupon(rawCode?) => Promise<boolean>, removeCoupon(), refreshQuote() }`. The hook refetches whenever `enabled`, `ticketTypeId`, `appliedCode` or the identity of `formResponses` changes.
- `useCheckout(eventId: string, user: CheckoutUser | null)` in `tiket-frontend/hooks/useCheckout.ts`, where `CheckoutUser = { id; name; email; phone? }`. It returns `{ activeOrder, hasActiveOrder, isSubmitting, errorMessage, completedTicketId, orderResponse, submitCheckout(payload: CreateOrderPayload, authenticatedUser?) => Promise<boolean>, checkActiveOrder, refreshActiveOrder(orderId?), resetCheckout }`. It checks the active order once on mount when `user` is non-null, opens Razorpay for paid orders, verifies payment, and refetches the active order on HTTP 409.
- `useAuth()` in `tiket-frontend/hooks/useAuth.ts` returns `{ sendOtp(email, name?) => { success, needsName? }, verifyOtp(email, otp) => { success }, isLoading, error, setError, ... }`. `verifyOtp` sets the client token but does not return the user.
- `getFormFields(eventId: string): Promise<FormField[]>` in `tiket-frontend/api/forms.ts` (signature checked by a targeted search only).
- `fetchFormFields(eventId)` and `fetchTicketTypes(eventId)` in `app/[eventSlug]/form/services/registrationService.ts` use raw `fetch` and are only called by `fetchRegistrationFormData`.
- `generateBrandTheme(seedHex?: string | null): Record<string, string>` in `tiket-frontend/lib/color.ts` returns `--brand-*` variables including `--brand-bg-color`, `--brand-active-bg-color`, `--brand-color`, `--brand-color-high-contrast`.
- `fetchEventPageData` in `app/[eventSlug]/api/eventPageServer.ts` returns `EventPageData = { event, user, hosts, availability }`.
- Form utilities in `app/[eventSlug]/form/components/RegistrationForm/utils.ts`: `getFieldAction(field, answers: Map<string,string>, ticketTypeId?)`, `getSharedFieldAction(field, answers, ticketTypeIds)`, `isTicketActive(tt: TicketType)`, `formatPrice(price: string)`, `normalizeAndSortFormFields(fields)`, `groupFieldsByPage(fields) => { pages, maxPage, sortedFields }`, `buildZodSchema(fields, ticketTypeId?: string | readonly string[])`, `buildFormResponses(formFields, data, ticketTypeId?) => { fieldId; responseValue }[]`, plus `evaluateVisibilityConditions`, `evaluateConditionRule`, `evaluateConditionGroup`, `extractChoices`.
- `validateRegistrationResponses(fields, responses) => { success, errors }` in `tiket-frontend/lib/validators/registration.validator.ts`.

## Glossary

- **Event_Page**: The public route `/$eventSlug` (`app/routes/$eventSlug.index.tsx` rendering `app/[eventSlug]/page.tsx`).
- **Static_Sections**: All Event_Page content outside Registration_Card: cover image, title, dates, calendar links, location and map, sanitized rich description, hosts and social links.
- **Event_Page_Server**: `fetchEventPageData` in `app/[eventSlug]/api/eventPageServer.ts`.
- **Registration_Card**: `app/[eventSlug]/components/RegistrationCard/`, the only interactive island on Event_Page.
- **Registration_Modal**: `app/[eventSlug]/components/RegistrationModal/`, the registration overlay mounted into `document.body` with `createPortal`.
- **Portal_Root**: The outermost element Registration_Modal renders inside `document.body`.
- **Summary_Panel**: `RegistrationModal/components/SummaryPanel/`, the event header, ticket switcher, price breakdown and coupon area.
- **Your_Info_Form**: `RegistrationModal/components/YourInfoForm/`, the dynamic registration fields and the primary CTA.
- **Otp_Verify_Step**: `RegistrationModal/components/OtpVerifyStep/`, the inline 6-digit email code step for guests.
- **Confirmation_Step**: `RegistrationModal/components/ConfirmationStep/`, the confirmed or pending-approval result view.
- **Modal_Hook**: The new hook (`useRegistrationModal` or `useEventFormFields` under `tiket-frontend/hooks/`) that owns form-field loading and modal step logic.
- **Field_Renderers**: `DynamicField`, `InputField`, `PhoneField`, `SelectField`, `DateTimeField`, `RatingField`.
- **Form_Utils**: The functions listed under "Verified signatures" from `RegistrationForm/utils.ts`.
- **Active_Ticket**: An availability tier from `availability.tiers` that is not hidden and for which `isTicketSelectable(tier, now)` is true.
- **Selected_Ticket**: The single Active_Ticket currently chosen for registration.
- **Quote**: The server response from `quoteOrder` held in `useOrderQuote().quote`, including `totalPaise` and the optional applied coupon.
- **Free_Ticket**: A Selected_Ticket whose Quote has `totalPaise === 0`, or, before a Quote is available, whose tier price is 0.
- **Approval_Event**: An event with `event.requireApproval === true`.
- **Guest**: A visitor for whom the current user value in Registration_Card is `null`.
- **Signed_In_User**: A visitor with a non-null user value (from the loader or from a completed Otp_Verify_Step).
- **Brand_Theme**: The object returned by `generateBrandTheme(event.theme?.color)` together with `event.theme?.fontFamily`.
- **Brand_CTA**: A full-width button styled with `background: var(--brand-bg-color)`, `color: var(--brand-color-high-contrast)` and hover `background: var(--brand-active-bg-color)`.
- **In_Flight_State**: Any period when `useCheckout().isSubmitting` is true, an OTP send or verify request is pending, or the Razorpay checkout is open.
- **Already_Registered_State**: `useCheckout().activeOrder` is non-null for this event while no order was created in the current session.
- **Desktop_Viewport**: Viewport width of 768px or more.
- **Mobile_Viewport**: Viewport width below 768px.
- **Quality_Gate**: `bun run typecheck`, `bun run lint` and `bun run test` run from the repo root, each exiting 0.

## Requirements

### Requirement 1: Strict SSR boundary on Event_Page

**User Story:** As an event visitor, I want the event page to render fully on the server, so that it loads fast and is indexable.

#### Acceptance Criteria

1. THE Event_Page SHALL render all Static_Sections from the data returned by Event_Page_Server with no client-side data requests.
2. THE Event_Page_Server SHALL return an object with exactly the keys `event`, `user`, `hosts` and `availability`.
3. THE Event_Page SHALL pass `availability.tiers` to Registration_Card as the only source of ticket types and remaining counts.
4. THE Registration_Card SHALL be the only Event_Page component that uses client state, effects or client-side requests.
5. WHEN the `$eventSlug.form.tsx` route is deleted, THE Event_Page_Server module SHALL export no `fetchRegistrationFormData` function and no `RegistrationFormData` type.
6. THE Event_Page SHALL keep accepting the existing `t`, `ticketTypeId` and `ticket_id` search parameters and SHALL pass the parsed selection to Registration_Card as the initial ticket selection.

### Requirement 2: Registration_Card status states

**User Story:** As an event visitor, I want the registration card to show the right state for the event, so that I know whether and how I can register without leaving the page.

#### Acceptance Criteria

1. WHILE `isAssociated` is true, THE Registration_Card SHALL show the host access notice and a "Manage Event" link to `/edit/$eventId/overview`.
2. WHILE `event.registrationStart` is later than the current time, THE Registration_Card SHALL show "Registration Not Started" with the formatted opening date and a disabled action button.
3. WHILE `event.registrationEnd` or `event.endDate` is at or before the current time, THE Registration_Card SHALL show "Registration Closed" and a disabled action button.
4. WHILE every Active_Ticket candidate is sold out or `availability.remaining` is 0, THE Registration_Card SHALL show "Sold Out" and a disabled action button.
5. WHILE `availability` contains tiers and none of them is an Active_Ticket, THE Registration_Card SHALL show a "No active tickets" state with a disabled action button.
6. IF `availability` is null, THEN THE Registration_Card SHALL show the "Availability Unavailable" notice and a disabled action button.
7. WHEN a Signed_In_User is in Already_Registered_State, THE Registration_Card SHALL show the order status as "Confirmed" or "Pending Approval".
8. WHILE a Signed_In_User is in Already_Registered_State and the active order has a ticket id and status `completed`, THE Registration_Card SHALL show a link to `/passes/$ticketId` for that ticket id.
9. THE Registration_Card SHALL contain no link or navigation to `/$eventSlug/form`.

### Requirement 3: Registration_Card open state and ticket choice

**User Story:** As an event visitor, I want to pick a ticket and press Register on the card, so that I can start registration in place.

#### Acceptance Criteria

1. WHILE registration is open and exactly 1 Active_Ticket exists, THE Registration_Card SHALL show the ticket name and its price as "Free" or "₹" followed by the amount.
2. WHILE registration is open and exactly 1 Active_Ticket exists, THE Registration_Card SHALL show no ticket radio list.
3. WHILE registration is open and more than 1 Active_Ticket exists, THE Registration_Card SHALL show a single-select Radix radio card list of the tiers.
4. THE Registration_Card SHALL contain no quantity stepper controls.
5. WHEN the initial ticket selection matches an Active_Ticket, THE Registration_Card SHALL preselect that ticket.
6. WHILE registration is open, THE Registration_Card SHALL show a Brand_CTA labelled "Request to Join" when the Selected_Ticket is a Free_Ticket of an Approval_Event, and "Register" otherwise.
7. WHEN the visitor activates the Registration_Card Brand_CTA, THE Registration_Card SHALL open Registration_Modal with the Selected_Ticket preselected and without changing the URL.

### Requirement 4: Portal mounting and brand theming

**User Story:** As an event visitor, I want the modal to match the event's branding, so that the experience feels consistent.

#### Acceptance Criteria

1. WHEN Registration_Modal opens, THE Registration_Modal SHALL render Portal_Root as a direct child of `document.body` through `createPortal`.
2. THE Portal_Root SHALL carry every CSS variable from Brand_Theme as an inline style property.
3. WHERE `event.theme.fontFamily` is set, THE Portal_Root SHALL apply that font family.
4. THE Registration_Modal stylesheets SHALL reference colors only through CSS variables defined in `app/globals.css` `:root` or the `--brand-*` variables.

### Requirement 5: Modal open, close and scroll behavior

**User Story:** As an event visitor, I want the modal to behave like a standard dialog, so that I can dismiss it predictably.

#### Acceptance Criteria

1. WHILE Registration_Modal is open, THE Registration_Modal SHALL prevent `document.body` from scrolling.
2. WHEN Registration_Modal closes, THE Registration_Modal SHALL restore the previous `document.body` overflow value.
3. WHEN the visitor presses Escape outside In_Flight_State, THE Registration_Modal SHALL close.
4. WHEN the visitor clicks the backdrop outside In_Flight_State, THE Registration_Modal SHALL close.
5. WHILE In_Flight_State is active, THE Registration_Modal SHALL stay open on Escape, backdrop click and close-button activation.
6. THE Registration_Modal SHALL show a circular close button labelled "Close" in the top-right corner.
7. THE Registration_Modal SHALL expose `role="dialog"`, `aria-modal="true"` and an accessible name.
8. THE Registration_Modal scrollable regions SHALL use the global `.scrollbar` class.

### Requirement 6: Lazy loading of form fields

**User Story:** As an event visitor, I want the form to load only when I open registration, so that the event page stays light.

#### Acceptance Criteria

1. WHEN Registration_Modal opens for the first time on an Event_Page visit, THE Modal_Hook SHALL request form fields with `getFormFields(event.id)`.
2. WHEN Registration_Modal opens again on the same Event_Page visit after a successful load, THE Modal_Hook SHALL reuse the loaded form fields without a new request.
3. WHILE form fields are loading, THE Your_Info_Form SHALL show a skeleton placeholder.
4. IF the form field request fails, THEN THE Your_Info_Form SHALL show an error message and a retry button that repeats the request.
5. THE Registration_Modal components SHALL receive form fields through props or the Modal_Hook return value and SHALL import nothing from `api/`.

### Requirement 7: Responsive layout

**User Story:** As an event visitor on any device, I want a layout that fits my screen, so that I can register comfortably.

#### Acceptance Criteria

1. WHILE the viewport is a Desktop_Viewport, THE Registration_Modal SHALL show Your_Info_Form in a left column of about 60% width and Summary_Panel in a right column of about 40% width.
2. WHILE the viewport is a Mobile_Viewport, THE Registration_Modal SHALL show a top bar titled "Registration" with the circular close button, then a compact Summary_Panel, then Your_Info_Form and its Brand_CTA, stacked vertically.

### Requirement 8: Your_Info_Form fields and pagination

**User Story:** As an event visitor, I want to fill in only the questions that apply to me, so that registration is quick.

#### Acceptance Criteria

1. THE Your_Info_Form SHALL show the heading "Your Info".
2. WHILE the Selected_Ticket is a Free_Ticket of an Approval_Event, THE Your_Info_Form SHALL show a "Pending organizer approval" pill next to the heading.
3. THE Your_Info_Form SHALL render each visible form field through the relocated Field_Renderers, with Name and Email marked required.
4. THE Your_Info_Form SHALL decide field visibility and required state with the relocated `getFieldAction` / `getSharedFieldAction` logic for the Selected_Ticket, producing the same results as the deleted `RegistrationForm`.
5. WHEN the Selected_Ticket changes, THE Your_Info_Form SHALL recompute field visibility and required state for the new Selected_Ticket.
6. WHILE the highest page number among visible fields is greater than 1, THE Your_Info_Form SHALL show Next and Back controls that move between pages.
7. WHILE the highest page number among visible fields is 1 or less, THE Your_Info_Form SHALL show no Next or Back controls.
8. WHEN the visitor activates Next, THE Your_Info_Form SHALL validate the fields of the current page and advance only when they are valid.
9. WHERE the visitor is a Signed_In_User, THE Your_Info_Form SHALL prefill the name and email fields with the user's name and email.

### Requirement 9: Primary CTA

**User Story:** As an event visitor, I want the main button to tell me exactly what happens and what I pay, so that I can register with confidence.

#### Acceptance Criteria

1. WHILE the Selected_Ticket is a Free_Ticket of an event that is not an Approval_Event, THE Your_Info_Form SHALL label the Brand_CTA "Register".
2. WHILE the Selected_Ticket is a Free_Ticket of an Approval_Event, THE Your_Info_Form SHALL label the Brand_CTA "Request to Join".
3. WHILE the Selected_Ticket is paid and a Quote is loaded, THE Your_Info_Form SHALL label the Brand_CTA "Pay ₹" followed by `quote.totalPaise / 100` formatted in the `en-IN` locale.
4. WHILE the Selected_Ticket is paid and no Quote is loaded, THE Your_Info_Form SHALL disable the Brand_CTA.
5. WHILE In_Flight_State is active, THE Your_Info_Form SHALL disable the Brand_CTA and show a busy indicator.
6. WHEN the visitor activates the Brand_CTA, THE Your_Info_Form SHALL validate all visible fields with the zod schema from `buildZodSchema` and with `validateRegistrationResponses`.
7. IF validation fails, THEN THE Your_Info_Form SHALL show the field errors and SHALL keep the visitor on the form.
8. IF `submitCheckout` fails, THEN THE Registration_Modal SHALL show `useCheckout().errorMessage` and keep all entered answers.

### Requirement 10: Summary_Panel header and ticket switcher

**User Story:** As an event visitor, I want to see what I am registering for and switch tickets in the modal, so that I don't have to close it.

#### Acceptance Criteria

1. THE Summary_Panel SHALL show a 40×40 rounded event thumbnail, the event title and the formatted event start date and time.
2. THE Summary_Panel SHALL show a "Ticket" row with the Selected_Ticket name.
3. WHILE exactly 1 Active_Ticket exists, THE Summary_Panel SHALL show the "Ticket" row without a chevron and without a switcher.
4. WHILE more than 1 Active_Ticket exists, THE Summary_Panel SHALL show a chevron on the "Ticket" row.
5. WHEN the visitor activates the "Ticket" row while more than 1 Active_Ticket exists, THE Summary_Panel SHALL toggle an inline single-select Radix radio list of Active_Tickets.
6. WHEN the visitor selects a different ticket in the Summary_Panel list, THE Registration_Modal SHALL set that ticket as the Selected_Ticket and pass its id as `ticketTypeId` to `useOrderQuote`.

### Requirement 11: Server-priced breakdown

**User Story:** As an event visitor paying for a ticket, I want an exact price breakdown from the server, so that what I see is what I pay.

#### Acceptance Criteria

1. THE Registration_Modal SHALL derive every displayed amount from Quote fields and SHALL perform no client-side price arithmetic other than paise-to-rupee display formatting.
2. WHILE the Selected_Ticket is paid and a Quote is loaded, THE Summary_Panel SHALL show the Quote subtotal.
3. WHILE the Quote platform fee passed to the customer is greater than 0, THE Summary_Panel SHALL show a "Platform Fee" row with that amount.
4. WHILE the Quote tax amount is greater than 0, THE Summary_Panel SHALL show a "Tax" row with that amount.
5. WHILE the Quote discount is greater than 0, THE Summary_Panel SHALL show a "Discount" row with that amount and a remove button.
6. WHEN the visitor activates the discount remove button, THE Summary_Panel SHALL call `removeCoupon`.
7. WHILE a Quote is loaded, THE Summary_Panel SHALL show a divider followed by a bold "Total" row equal to `quote.totalPaise` formatted in rupees.
8. WHILE `useOrderQuote().isLoading` is true, THE Summary_Panel SHALL show a loading placeholder in place of the amounts.
9. IF `useOrderQuote().quoteError` is non-empty, THEN THE Summary_Panel SHALL show the error text and a retry button that calls `refreshQuote`.
10. THE Registration_Modal SHALL request a new Quote only when the modal opens, the Selected_Ticket changes, a coupon is applied or removed, or the visitor retries, and SHALL send no Quote request per form keystroke.

### Requirement 12: Coupons

**User Story:** As an event visitor with a coupon, I want to apply it in the summary, so that I see my discounted total before paying.

#### Acceptance Criteria

1. WHILE the Selected_Ticket is paid and no coupon is applied, THE Summary_Panel SHALL show an "Add a coupon" trigger styled with `color: var(--brand-color)`.
2. WHEN the visitor activates "Add a coupon", THE Summary_Panel SHALL reveal a coupon text input and an "Apply" button.
3. WHEN the visitor activates "Apply", THE Summary_Panel SHALL call `applyCoupon` with the trimmed input value.
4. WHEN `applyCoupon` resolves to true, THE Summary_Panel SHALL show the Discount row from the new Quote.
5. IF `applyCoupon` resolves to false, THEN THE Summary_Panel SHALL show `couponError` verbatim below the coupon input.
6. WHEN the visitor submits checkout with an applied coupon, THE Registration_Modal SHALL send `appliedCode` as `code` in the `submitCheckout` payload.

### Requirement 13: Checkout for Signed_In_User

**User Story:** As a signed-in visitor, I want to register or pay without leaving the modal, so that I finish in one place.

#### Acceptance Criteria

1. WHEN a Signed_In_User activates the Brand_CTA with valid answers, THE Registration_Modal SHALL call `submitCheckout` with `eventId`, the Selected_Ticket id as `ticketTypeId`, the `buildFormResponses` result as `formResponses` and the applied coupon code.
2. WHEN `submitCheckout` resolves to true for a Free_Ticket, THE Registration_Modal SHALL show Confirmation_Step.
3. WHEN `submitCheckout` resolves to true after Razorpay payment verification, THE Registration_Modal SHALL show Confirmation_Step.
4. IF the Razorpay checkout is dismissed or the payment fails, THEN THE Registration_Modal SHALL return to Your_Info_Form with all answers kept and show `errorMessage` when non-empty.
5. THE Registration_Modal SHALL complete checkout without full page reloads or route changes.

### Requirement 14: Inline guest OTP verification

**User Story:** As a guest, I want to verify my email inline, so that I can register without a separate sign-in page.

#### Acceptance Criteria

1. WHEN a Guest activates the Brand_CTA with valid answers, THE Registration_Modal SHALL call `sendOtp` with the email and name from the form answers.
2. WHEN `sendOtp` returns `success: true`, THE Registration_Modal SHALL show Otp_Verify_Step with the target email.
3. IF `sendOtp` returns `success: false`, THEN THE Registration_Modal SHALL keep Your_Info_Form visible and show `useAuth().error`, or a name-required message when `needsName` is true.
4. THE Otp_Verify_Step SHALL accept exactly 6 numeric digits through a component from `@/components/ui/`.
5. WHILE fewer than 6 digits are entered, THE Otp_Verify_Step SHALL disable the verify button.
6. WHEN the visitor activates Back in Otp_Verify_Step, THE Registration_Modal SHALL show Your_Info_Form with every previously entered answer, page position and Selected_Ticket unchanged.
7. WHEN the visitor activates "Resend code", THE Otp_Verify_Step SHALL call `sendOtp` again for the same email.
8. IF `verifyOtp` returns `success: false`, THEN THE Otp_Verify_Step SHALL show `useAuth().error` and keep the entered code editable.
9. WHEN `verifyOtp` returns `success: true`, THE Registration_Modal SHALL resolve the authenticated user and store it as the current user in Registration_Card state.
10. WHEN the guest becomes a Signed_In_User and `refreshActiveOrder` returns an existing order, THE Registration_Modal SHALL show the Already_Registered_State view instead of calling `submitCheckout`.
11. WHEN the guest becomes a Signed_In_User and `refreshActiveOrder` returns null, THE Registration_Modal SHALL call `submitCheckout` with the verified user and continue as in Requirement 13.

### Requirement 15: Confirmation_Step

**User Story:** As a registrant, I want a clear result and a direct link to my pass, so that I know I am in.

#### Acceptance Criteria

1. WHEN the resulting order status is `completed`, THE Confirmation_Step SHALL show "Registration Confirmed".
2. WHEN the resulting order status is `pending_approval`, THE Confirmation_Step SHALL show "Pending Approval" with text that the organizer will review the request.
3. WHILE Already_Registered_State is active after OTP verification, THE Confirmation_Step SHALL show "Already Registered" with the existing order status.
4. WHILE a ticket id is available from `completedTicketId` or `activeOrder.ticketId` and the status is `completed`, THE Confirmation_Step SHALL show a "View Entry Pass" link to `/passes/$ticketId`.
5. WHEN Registration_Modal closes after Confirmation_Step, THE Registration_Card SHALL show the Already_Registered_State for the current user.

### Requirement 16: Relocation and deletion of the old form route

**User Story:** As a maintainer, I want one registration implementation, so that there is no dead code to keep in sync.

#### Acceptance Criteria

1. THE codebase SHALL contain the Field_Renderers under `app/[eventSlug]/components/RegistrationModal/components/fields/` with their CSS modules and existing tests.
2. THE codebase SHALL contain the Form_Utils under `app/[eventSlug]/components/RegistrationModal/functions/` with unchanged behavior.
3. THE codebase SHALL contain no `tiket-frontend/app/routes/$eventSlug.form.tsx` file.
4. THE codebase SHALL contain no `tiket-frontend/app/[eventSlug]/form/` directory.
5. THE `tiket-frontend` source SHALL contain no reference to the `/$eventSlug/form` route or to modules under `app/[eventSlug]/form/`, including in the regenerated `app/routeTree.gen.ts`.
6. THE codebase SHALL contain no re-export, redirect or alias that preserves the old `/$eventSlug/form` path.

### Requirement 17: Architecture and code rules

**User Story:** As a maintainer, I want the new code to follow AGENTS.md, so that it stays consistent with the rest of the frontend.

#### Acceptance Criteria

1. THE Registration_Modal and its sub-components SHALL render UI only and receive data and callbacks through props or hooks.
2. THE Modal_Hook SHALL own form-field loading, step transitions, OTP orchestration and checkout orchestration.
3. THE new and changed files SHALL use no `any` type and no `as any` cast.
4. THE new and changed files SHALL import types with `import type` or inline `type` modifiers.
5. THE Registration_Modal SHALL use interactive primitives only from `@/components/ui/` and SHALL use no raw `<select>` or `<input type="radio|checkbox">` elements.
6. THE Registration_Modal `.module.css` files SHALL contain no hex or `rgb()` color literals.
7. THE Registration_Modal SHALL use the folder layout `PascalCase/index.tsx` plus `PascalCase.module.css`, with sub-components under `components/` and helper functions under `functions/`.

### Requirement 18: Tests and quality gate

**User Story:** As a maintainer, I want automated tests for the new flow, so that regressions are caught.

#### Acceptance Criteria

1. THE test suite SHALL verify with React Testing Library and Happy DOM that activating the Registration_Card Brand_CTA opens Registration_Modal inside `document.body`, performs no navigation to `/$eventSlug/form`, and sets `--brand-bg-color` on Portal_Root.
2. THE test suite SHALL verify that a single-Active_Ticket event shows no ticket switcher in Registration_Card or Summary_Panel.
3. THE test suite SHALL verify that switching tickets in Summary_Panel for a multi-ticket event calls `quoteOrder` with the new `ticketTypeId`.
4. THE test suite SHALL verify that "Add a coupon" reveals the input, that Apply calls `quoteOrder` with the code, that a successful response shows the server discount, and that a failed response shows the server error message.
5. THE test suite SHALL verify that a Guest submission shows Otp_Verify_Step, that a successful `verifyOtp` leads to `submitCheckout`, and that the flow ends in Confirmation_Step.
6. THE test suite SHALL verify that Back in Otp_Verify_Step restores every entered answer.
7. THE test suite SHALL keep the conditional-visibility coverage from the deleted `RegistrationForm.test.tsx` by porting those cases to Your_Info_Form or Form_Utils tests.
8. WHEN the feature is complete, THE Quality_Gate SHALL pass with every command exiting 0 and no skipped tests or disabled lint rules.

## Preliminary Implementation Plan (≤10 bullets, to be refined in design.md)

1. Move Field_Renderers, `FormFieldsSection`, shared field types and Form_Utils from `form/components/RegistrationForm/` into `RegistrationModal/components/fields/`, `RegistrationModal/types.ts` and `RegistrationModal/functions/`; move their tests alongside.
2. Add `hooks/useEventFormFields.ts` (lazy `getFormFields` with cache and retry) and `hooks/useRegistrationModal.ts` (step machine `form | otp | confirmation`, react-hook-form state, OTP and checkout orchestration over `useAuth`, `useCheckout`, `useOrderQuote`).
3. Build `RegistrationModal/index.tsx`: `createPortal` to `document.body`, Brand_Theme on Portal_Root, scroll lock, Escape/backdrop close guarded by In_Flight_State, responsive 60/40 grid.
4. Build `SummaryPanel`, `YourInfoForm`, `OtpVerifyStep` and `ConfirmationStep` as UI-only components with CSS modules using only CSS variables.
5. Update `useRegistrationCard` and `RegistrationCard` for the 1-ticket summary and multi-ticket radio modes, call `useCheckout` for the already-registered check, hold the current user state, and open the modal instead of linking.
6. Remove `fetchRegistrationFormData`, `RegistrationFormData` and the `registrationService` import from `eventPageServer.ts`.
7. Delete `$eventSlug.form.tsx` and `app/[eventSlug]/form/`, regenerate `routeTree.gen.ts`, and confirm no references remain.
8. Write the tests in Requirement 18 and port the conditional-visibility cases.
9. Run `bun run typecheck`, `bun run lint` and `bun run test` from the repo root and fix failures.

## Open Questions and AGENTS.md Conflicts

These are recorded instead of resolved silently. Each has a proposed default that the design will use unless the user decides otherwise.

1. **Allowlist vs. files the design must read.** These files are outside the strict allowlist but are needed:
   - `tiket-frontend/types/commerce.ts`: to get the real Quote field names for subtotal, platform fee, tax and discount (Requirement 11). Only `totalPaise` and `coupon` are confirmed now.
   - `tiket-frontend/hooks/useRegistrationCard.ts`, `app/[eventSlug]/utils/ticketSelection.ts` and `RegistrationCard/components/TicketOptions/`: `RegistrationCard` already depends on these. They were read while writing this document to avoid inventing behavior; changing `useRegistrationCard` modes (`registration | price | radio`) is likely required.
   - `app/[eventSlug]/api/eventApi.ts`: to confirm `AuthenticatedUser` fits `CheckoutUser` (`id`, `name`, `email`, `phone?`).
   - `tiket-frontend/constants/config.ts` and an auth API wrapper (for example `api/auth.ts`): the old `GuestOtpModal` calls `api.get(API_ENDPOINTS.AUTH.ME)` directly inside a component. The new flow needs an `api/` wrapper for "get current user" after `verifyOtp`, because `verifyOtp` does not return the user.
   - `tiket-frontend/components/ui/` listing: to confirm `radio-group`, `input`, `button`, `skeleton` and an OTP input component exist. If no OTP component exists, the default is the shadcn `Input` with `inputMode="numeric"` and `maxLength={6}`, matching the old modal.
   - `tiket-frontend/app/globals.css`: to check required neutral variables and add any missing ones to `:root`.
   - New files `hooks/useRegistrationModal.ts` and `hooks/useEventFormFields.ts` are outside the editable list, but the request names them.
2. **AGENTS.md names `RegistrationForm` as the frontend condition enforcement point.** Deleting `form/` removes that component. Proposed default: Your_Info_Form plus the relocated Form_Utils become the enforcement point, and AGENTS.md is updated to say `YourInfoForm` only if the user approves editing AGENTS.md.
3. **Condition model mismatch.** AGENTS.md says conditions are simple `IF` only (`{ fieldId; allowedValues }`), but the existing Form_Utils also evaluate `ConditionRule` / `ConditionGroup` / `VisibilityConditions`. Proposed default: relocate the utilities unchanged and do not alter condition semantics in this feature.
4. **`createPortal` vs. "Radix primitives only".** The request mandates a custom `createPortal` modal. Radix `Dialog` also portals into `document.body`. Proposed default: follow the explicit request (`createPortal`) and use Radix primitives for every control inside the modal.
5. **Quote refetch on keystrokes.** `useOrderQuote` refetches whenever the identity of `formResponses` changes. In the old flow the quote was only enabled on the review step. Showing a live Quote beside the editable form would refetch on every keystroke. Proposed default: do not pass live `formResponses` to `useOrderQuote` while the form is open (Requirement 11.10). The server still re-prices and checks eligibility inside `createOrder`. Open: does any coupon or pricing rule depend on form responses at quote time?
6. **Draft persistence.** The old `RegistrationForm` saved answers and coupon to `localStorage` per user and event. The request does not mention it. Proposed default: keep answers in memory for the Event_Page visit, including across modal close and reopen, and drop `localStorage` drafts. `useCheckout` still clears the old keys.
7. **"Already registered? Sign in" link.** The old form linked to `/signin?redirect=/{slug}/form`. Proposed default: remove the link, since guest OTP covers sign-in. Alternative: point `redirect` at `/{slug}`.
8. **Pass link while pending approval.** A pending-approval order may have no ticket id. Proposed default: show the `/passes/$ticketId` link only when status is `completed` and a ticket id exists (Requirements 2.8 and 15.4), matching current behavior.
9. **Loader user after guest OTP.** After verification, the server-loaded `user` is stale. Proposed default: update the Registration_Card local user state only, with no `router.invalidate()`, so Static_Sections are not re-fetched.
10. **Overlapping helpers.** `formatPrice` (Form_Utils) and `formatTicketPrice` (`RegistrationCard/functions/`) overlap, and `isTicketActive` works on `TicketType` while the modal uses availability tiers. Proposed default: relocate both unchanged as requested, and keep `isTicketActive` only if a caller remains, deleting it otherwise.
11. **Tests for deleted components.** `RegistrationForm.test.tsx`, `CheckoutReview.test.tsx` and `TicketSelector.test.tsx` cover components that will be deleted. Proposed default: delete them with their components and port the condition and coupon cases to the new tests (Requirement 18.7). This is removal of dead tests, not skipping.
12. **Razorpay over the portal.** The Razorpay checkout opens its own overlay while Registration_Modal holds the body scroll lock. Proposed default: keep the modal open in In_Flight_State and rely on Razorpay's z-index. This needs a manual check because Happy DOM cannot cover it.
