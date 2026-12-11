# Implementation Plan

## Overview

Tasks run in order: write exploration tests that fail on the unfixed code, write preservation tests that pass on it, implement the backend and frontend fix, then verify with property, integration and regression tests.

## Tasks

- [x] 1. Add the property-testing dependency
  - [x] 1.1 Add `fast-check` as a dev dependency to `tiket-backend` and `tiket-frontend` with `bun add -d fast-check`
    - Confirm `bun run typecheck` still exits 0 after the install
    - _Requirements: 2.1, 2.9_

- [x] 2. Write exploration tests that fail on the unfixed code
  - [x] 2.1 Backend exploration test in `tiket-backend/tests/multi-select-array.test.ts`
    - Assert `validateFormResponses` accepts `{ fieldId, responseValue: ["React", "Bun"] }` for an active Multi Select field
    - Assert the `checkoutBody` JSON schema validates an array `responseValue` with Fastify's AJV options (`coerceTypes: "array"`, `allowUnionTypes: true`) and leaves a plain string unchanged
    - These fail on the unfixed code (`.trim` on an array, schema rejects arrays)
    - _Requirements: 1.1, 2.1_
  - [x] 2.2 Frontend exploration test for `buildFormResponses` in `app/[eventSlug]/components/RegistrationModal/functions/__tests__/formUtils.test.ts`
    - Assert an array answer yields `responseValue` equal to the array, not `'["React","Bun"]'`
    - _Requirements: 1.1, 2.1_
  - [x] 2.3 Frontend exploration tests for the attendee views
    - Add tests under `AttendeeDetailModal/__tests__/` and `ApprovalsPanel/__tests__/`, mocking `getAttendeeFormResponses` with `value: ["React", "Bun"]`
    - Assert two list items render and the text contains no `[` or `"`
    - _Requirements: 1.2, 1.3, 2.2, 2.3_

- [x] 3. Write preservation tests that pass on the unfixed code
  - [x] 3.1 Write property test for Property 2: validation does not depend on the input encoding
    - **Property 2: Preservation - validation does not depend on the input encoding**
    - Baseline: generate Multi Select configs (choices, `allowCustom`, `min`, `max`, `isRequired`) and option arrays, send them through a single `encodeMulti(array)` helper (JSON string for now), and record accept or reject plus the error message
    - **Validates: Requirements 2.9**
  - [x] 3.2 Write property test for Property 3: non-Multi Select answers stay strings
    - **Property 3: Preservation - non-Multi Select answers stay strings**
    - Baseline: for every other field type and for `isMulti: false`, generated string answers are accepted or rejected as before and stored trimmed
    - **Validates: Requirements 3.1, 3.2**
  - [x] 3.3 Write property test for Property 5: visibility rules and insights are unchanged
    - **Property 5: Preservation - visibility rules and insights are unchanged**
    - Baseline: generated rules (`equals`, `not_equals`, `in`) and answers evaluated with `evaluateVisibilityConditions` and `evaluateConditionRule` using the JSON-string answer form
    - **Validates: Requirements 3.4, 3.5**
  - [x] 3.4 Write property test for Property 7: empty and hidden answers are omitted
    - **Property 7: Preservation - empty and hidden answers are omitted**
    - Baseline: generated form states through `buildFormResponses`, asserting empty strings, empty arrays and hidden fields are dropped
    - **Validates: Requirements 3.3**
  - [x] 3.5 Write preservation example tests for the attendee views
    - `AttendeeDetailModal`: a `file:` value renders the "Download file" button, an empty value renders `(No answer provided)`
    - `ApprovalsPanel`: an empty value renders `—`
    - _Requirements: 3.6, 3.7_

- [x] 4. Checkpoint: confirm the test baseline
  - Run the new tests on the unfixed code. Tasks 2.1 to 2.3 must fail for the expected reason, and tasks 3.1 to 3.5 must pass. Ask the user if anything is unclear.

- [x] 5. Implement the backend fix
  - [x] 5.1 Create `tiket-backend/src/utils/response-values.ts`
    - Export `ResponseValue`, `isMultiSelectField`, `parseLegacyList`, `normalizeResponseValue`, `coerceStoredValue`, `formatResponseValue`, `encodeForConditions` and `unpackValues` with the signatures in the design
    - `normalizeResponseValue` throws `HttpError(400, "Invalid answer for <label>.")` for an array on a non-Multi Select field
    - `coerceStoredValue` never throws and falls back to comma-split
    - _Requirements: 2.1, 2.4, 2.5, 2.8, 3.1, 3.2_
  - [x] 5.2 Update `src/utils/registration-validation.ts`
    - Widen `FormResponse.responseValue` to `ResponseValue`
    - Normalize first, build the answers map with `encodeForConditions`, replace the inline `JSON.parse` and comma-split block with the normalized array, and return the normalized `FormResponse[]`
    - Add `normalizeFormResponses(fields, responses)`
    - Keep all existing error messages and checks
    - _Requirements: 2.4, 2.9, 3.4_
  - [x] 5.3 Update `src/_schemas/order.schema.ts` and `src/db/schema/forms.schema.ts`
    - Set `responseValue` to `{ type: ["string", "array"], maxLength: 10000, maxItems: 100, items: { type: "string", maxLength: 10000 } }`
    - Set `TicketFormResponseItem.responseValue` to `string | string[]`
    - _Requirements: 2.1_
  - [x] 5.4 Update `src/services/checkout.service.ts`
    - Use the normalized responses from `validateFormResponses`, build the hidden-field filter map with `encodeForConditions`, and call `normalizeFormResponses` on the `complimentary` and `skipFormValidation` paths
    - _Requirements: 2.1, 2.4, 3.3, 3.8_
  - [x] 5.5 Update the organizer answers endpoint and insights in `src/controllers/attendee.controller.ts` and `src/_schemas/attendee.schema.ts`
    - Return `value: coerceStoredValue(field, stored)` (`[]` for a missing Multi Select answer, `""` otherwise)
    - Replace the local `unpackValues` with the shared one and parse numbers only from strings
    - Change the response schema `value` to `anyOf` string or array of strings
    - _Requirements: 2.8, 3.5_
  - [x] 5.6 Update the text consumers to use `formatResponseValue`
    - `src/controllers/ticket.controller.ts`, `src/services/registration-info.service.ts`, `src/controllers/email.controller.ts` and `src/services/notifications.service.ts`
    - Response schemas for the pass and info page stay `string`
    - _Requirements: 2.5, 2.6_
  - [x] 5.7 Add the data migration
    - Generate `tiket-backend/drizzle/0009_*.sql` with `bunx --bun drizzle-kit generate --custom --config ./drizzle.config.ts` from `tiket-backend`
    - Write idempotent SQL that converts valid JSON-array strings for active Multi Select fields to jsonb arrays, using a `pg_temp` helper with an exception block, preserving item order and other keys
    - Do not edit any earlier migration
    - _Requirements: 2.7_

- [x] 6. Implement the frontend fix
  - [x] 6.1 Update types
    - `types/order.ts`: `PurchaseFormResponse.responseValue: string | string[]`
    - `types/attendee.ts` `FormResponseItem.value` and `types/operations.ts` `AttendeeFormResponseItem.value`: `string | string[]`
    - _Requirements: 2.1, 2.8_
  - [x] 6.2 Update `buildFormResponses` in `formUtils.ts`
    - Return `PurchaseFormResponse[]`, passing trimmed non-empty arrays through and dropping empty ones
    - Keep the `JSON.stringify` only in the internal answers map used by the evaluators
    - _Requirements: 2.1, 3.3, 3.4_
  - [x] 6.3 Create `components/ResponseAnswer/index.tsx` and `ResponseAnswer.module.css`
    - Props `value: string | string[]` and `emptyLabel: string`
    - Render a `<ul>` for a non-empty array, the string otherwise, and `emptyLabel` for an empty value
    - Use CSS variables from `app/globals.css` only, no store or API imports
    - _Requirements: 2.2, 2.3, 3.7_
  - [x] 6.4 Use `ResponseAnswer` in the attendee views
    - `AttendeeDetailModal/index.tsx`: guard the `file:` check with `typeof resp.value === "string"` and render `<ResponseAnswer emptyLabel="(No answer provided)" />` otherwise
    - `ApprovalsPanel/index.tsx`: render `<ResponseAnswer emptyLabel="—" />`
    - _Requirements: 2.2, 2.3, 3.6, 3.7_

- [x] 7. Verify the fix with property and unit tests
  - [x] 7.1 Write property test for Property 1: Multi Select answers are sent, stored and read as arrays
    - **Property 1: Bug Condition - Multi Select answers are sent, stored and read as arrays**
    - Over generated non-blank option arrays and their legacy encodings (`JSON.stringify`, comma-joined without commas in items), `buildFormResponses` emits the trimmed array, `normalizeResponseValue` returns the same array for all encodings, and normalizing twice changes nothing
    - **Validates: Requirements 2.1, 2.4, 2.8**
  - [x] 7.2 Extend the preservation property tests 3.1, 3.2, 3.3 and 3.4 to the array form
    - Switch `encodeMulti` in 3.1 to compare the array form with the JSON-string form (same accept or reject, same message)
    - In 3.2 add arrays for non-Multi Select fields and expect a 400
    - In 3.3 compare `encodeForConditions(array)` results with the legacy string and add `unpackValues(array)` equal to `unpackValues(JSON.stringify(array))`
    - In 3.4 assert every output `responseValue` is a string or an array of strings
    - _Requirements: 2.9, 3.1, 3.2, 3.3, 3.4, 3.5_
  - [x] 7.3 Write property test for Property 4: read path returns arrays exactly for Multi Select
    - **Property 4: Preservation - read path returns arrays exactly for Multi Select**
    - Generate stored values (array, JSON-array string, comma-separated string, plain string, malformed JSON) and field types; assert the result is `string[]` if and only if the field is an active Multi Select, that nothing throws, and that coercing twice equals coercing once
    - **Validates: Requirements 2.7, 2.8**
  - [x] 7.4 Write property test for Property 6: text formatting joins options without brackets
    - **Property 6: Text formatting joins options without brackets**
    - `formatResponseValue(array)` equals `array.join(", ")`, an empty array gives `""`, and a string is returned unchanged
    - **Validates: Requirements 2.5, 2.6**
  - [x] 7.5 Write unit tests for the helpers and the new component
    - Cover `parseLegacyList`, `normalizeResponseValue` and `coerceStoredValue` edge cases: empty array, blank items, a custom answer containing a comma, malformed JSON, `isMulti: false`
    - Cover `ResponseAnswer`: array, string, empty string and empty array
    - Confirm tasks 2.1 to 2.3 now pass
    - _Requirements: 2.2, 2.3, 2.4, 3.2, 3.7_

- [x] 8. Integration, migration and regression tests
  - [x] 8.1 Backend integration tests in `tiket-backend/tests/commerce.integration.test.ts` style
    - Register with an array answer and read the stored row (array), the form-responses endpoint (array), the pass endpoint (string `"A, B"`) and an email variable (`"A, B"`)
    - Register with a legacy JSON-string answer and confirm an array is stored
    - Register on the complimentary path and confirm an array is stored
    - Confirm an array for a single-select field returns 400
    - Confirm the response schema serializes both shapes without coercion, and switch the response schema to a `type` union if `anyOf` serialization misbehaves
    - _Requirements: 2.1, 2.4, 2.5, 2.6, 2.8, 3.1, 3.8_
  - [x] 8.2 Migration test
    - Seed a valid JSON-array string, a malformed string, a comma-separated string, an already-converted array and a non-Multi Select string that looks like an array
    - Run the migration twice and assert the expected rows and idempotence
    - _Requirements: 2.7_
  - [ ] 8.3 Run the quality gate from the repo root
    - `bun run typecheck`, `bun run lint`, `bun run test` all exit 0
    - Existing `forms-jsonb`, `pools-and-conditions`, `foundation` and `commerce.integration` suites pass unmodified
    - _Requirements: 3.1, 3.4, 3.8_

- [ ] 9. Final checkpoint
  - Ensure all tests pass and ask the user if questions arise.

## Notes

- Use only `bun` and `bunx`. No `any` or `as any`. Use `import type` for types. Never edit an applied migration. Never skip or disable tests or lint rules.
- Deploy the backend before the frontend. The backend accepts both the array and the legacy string form, so the order is safe either way.
- The preservation tests in tasks 3.1 to 3.4 are written against the unfixed code and extended to the array form in task 7.2.
- Run the migration from task 5.7 against a copy of production data before applying it.
- Task 8.2 was verified by running the migration twice against a scratch Postgres database (seeded rows, then dropped), not as an automated test, because the test suite has no database.
- Task 8.3: typecheck and lint exit 0 and the frontend suite passes. The full backend run has 6 failures in ealtime-pubsub.test.ts that also occur without the changes in this spec: email-info-url.test.ts leaves FRONTEND_URL set, which turns the realtime tests' CORS checks into 403s. Each file passes on its own.
