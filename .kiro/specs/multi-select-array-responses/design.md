# multi-select-array-responses Bugfix Design

## Overview

A Multi Select answer is stringified with `JSON.stringify` in `buildFormResponses` (frontend), accepted as a `string` by `POST /api/orders`, stored as a string in `form_responses.responses[].responseValue` (jsonb), and printed raw by the attendee views. The fix makes an array the canonical value wherever a Multi Select answer is stored or sent to the organizer UI.

Key decisions:

1. **Canonical shape.** `responseValue` becomes `string | string[]`. It is `string[]` only for an active Multi Select question (`fieldType === "multi_select"` and `options.isMulti !== false`). Every other question type stays `string`.
2. **One backend module owns the conversion.** A new `src/utils/response-values.ts` holds the pure helpers. Controllers and services call it instead of each parsing JSON themselves.
3. **Legacy tolerance on write.** Older clients may still send a JSON-encoded array string or a comma-separated string. Both are converted to `string[]` before validation, so the stored shape is always an array.
4. **Legacy tolerance on read, plus a data migration.** A custom Drizzle SQL migration converts existing rows whose Multi Select value is a valid JSON array string. A read-time coercion handles anything the migration cannot convert, so no reader sees a string for a Multi Select question.
5. **Only the organizer answers endpoint returns arrays.** `GET /api/attendees/:eventId/:ticketId/form-responses` returns `value: string[]` for Multi Select. Email variables, pass tokens, the pass page and the info page receipt keep receiving `string`, produced by a join helper (`"A, B"`). Those consumers stay unchanged and no brackets reach text contexts.
6. **Condition evaluation is untouched.** The visibility evaluators keep their `Map<string, string>` input. The backend builds that map from the normalized value (arrays become the JSON string the evaluators already parse). This is an internal representation and is never stored.
7. **Smallest frontend change.** `buildFormResponses` passes arrays through. A new presentational `ResponseAnswer` component renders a list and is used by `AttendeeDetailModal` and `ApprovalsPanel`.

### Options considered

| Option                                                                                 | Diff size | Fixes display | Fixes storage | Verdict                                                                                              |
| -------------------------------------------------------------------------------------- | --------- | ------------- | ------------- | ---------------------------------------------------------------------------------------------------- |
| A. Parse the string in `AttendeeDetailModal` only                                      | Small     | Yes           | No            | Rejected. The request says to store an array, and every other reader would still parse ad hoc.       |
| B. Store arrays; organizer endpoint returns arrays; text consumers get a joined string | Medium    | Yes           | Yes           | **Chosen**                                                                                           |
| C. Store arrays and return arrays from every endpoint (pass, receipt, email data)      | Large     | Yes           | Yes           | Rejected. Pass tokens and email variables only deal in strings, so every consumer needs a join step. |

## Glossary

- **Bug_Condition (C)**: A guest answer to an active Multi Select question that contains one or more options. Under C the answer is sent, stored and displayed as a JSON-encoded string.
- **Property (P)**: Under C the answer is sent and stored as `string[]`, and organizer views render one list item per option.
- **Preservation**: Behavior for every input outside C: other question types, `isMulti: false`, hidden or empty answers, condition results, insight counts, `file:` answers and server-owned pricing and permissions.
- **Active Multi Select**: A form field with `fieldType === "multi_select"` whose `options.isMulti` is not `false`.
- **Legacy encoding**: A Multi Select answer as a JSON-array string (`"[\"A\",\"B\"]"`) or a comma-separated string (`"A, B"`).
- **`form_responses.responses`**: jsonb column typed `TicketFormResponseItem[]` in `src/db/schema/forms.schema.ts`.
- **`ResponseAnswer`**: New presentational component in `tiket-frontend/components/ResponseAnswer/` that renders a string or a list.

## Bug Details

### Bug Condition

The bug manifests whenever a guest answers an active Multi Select question. `buildFormResponses` calls `JSON.stringify` on the array, `order.schema.ts` declares `responseValue` as `{ type: "string" }`, `validateFormResponses` re-parses the string, and the string is persisted. Attendee views print it unchanged.

**Formal Specification:**

```
FUNCTION isBugCondition(X)
  INPUT: X of type { field: FormField, answer: string[] }
  OUTPUT: boolean

  RETURN X.field.fieldType = "multi_select"
         AND X.field.options.isMulti != false
         AND X.answer.length >= 1
END FUNCTION
```

### Examples

- Guest selects `React` and `Bun`. Sent: `{ "responseValue": "[\"React\",\"Bun\"]" }`. Stored the same. Attendee modal shows `["React","Bun"]`. Expected: stored `["React","Bun"]`, modal shows two list items.
- Guest selects one option, `React`. Sent and stored as `"[\"React\"]"`. Expected: `["React"]`, one list item.
- Older client sends `"React, Bun"`. Stored as the raw string. Expected: `["React","Bun"]`.
- Registration email contains `{{responses.Skills}}`. Currently renders `["React","Bun"]`. Expected `React, Bun`.
- Not in C: a Select answer `"M"`, a text answer, a Multi Select saved with `isMulti: false`, or an empty Multi Select. These stay strings or are omitted.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**

- Non-Multi Select answers are sent, stored and displayed as plain strings (3.1), including a Multi Select question saved with `isMulti: false` (3.2).
- Empty answers and answers for hidden fields are not stored (3.3).
- Visibility, require and hide rules give the same results for `equals`, `not_equals`, `in` and `contains` (3.4).
- Insight distributions count each option once with the same percentages (3.5).
- A `file:` answer still renders a "Download file" button in `AttendeeDetailModal` (3.6).
- Empty answers still show `(No answer provided)` in the modal and `—` in Pending Approvals (3.7).
- Pricing, capacity, payment verification and permissions stay server-owned and unchanged (3.8).

**Scope:**
All inputs where `isBugCondition` is false are unaffected. This includes every other field type, the pass page and info page rendering code (they still receive strings), and the DDL of `form_responses` (no column change).

## Hypothesized Root Cause

1. **The wire and storage type is `string` (confirmed).** `PurchaseFormResponse.responseValue`, `order.schema.ts`, `FormResponse`, `TicketFormResponseItem` and the `value` fields of the attendee APIs are all `string`, so an array can only travel as encoded text.
2. **The frontend encodes the array before sending (confirmed).** `buildFormResponses` in `formUtils.ts` returns `JSON.stringify(val)` for arrays.
3. **Each reader decodes on its own (confirmed).** `validateFormResponses` parses JSON with a comma-split fallback and insights `unpackValues` parses JSON again. The attendee modal and Pending Approvals panel never decode, so they print the raw string.
4. **Condition evaluators sniff `[` and `]` (contributing, not changed).** They rely on the JSON string form for their internal answers map. They are not the source of the bug and keep working through `encodeForConditions`.

## Correctness Properties

Property 1: Bug Condition - Multi Select answers are sent, stored and read as arrays

_For any_ answer where `isBugCondition` holds, the fixed system shall emit `responseValue` as an array of the trimmed, non-blank options, store the same array in `form_responses.responses`, and return it as `value: string[]` from the attendee form-responses endpoint. Legacy encodings of the same options (JSON-array string, comma-separated string) shall produce the same stored array.

**Validates: Requirements 2.1, 2.4, 2.8**

Property 2: Preservation - validation does not depend on the input encoding

_For any_ Multi Select field configuration and any array of strings, `validateFormResponses` shall accept or reject the array form exactly as it does the legacy JSON-string form, with identical error messages.

**Validates: Requirements 2.9**

Property 3: Preservation - non-Multi Select answers stay strings

_For any_ question outside C (any other field type, or `isMulti: false`) and any string answer, the system shall store the trimmed string, and an array answer shall be rejected with a 400 error.

**Validates: Requirements 3.1, 3.2**

Property 4: Preservation - read path returns arrays exactly for Multi Select

_For any_ stored value (array, JSON-array string, comma-separated string or plain string) and any field type, the read-time coercion shall return `string[]` if and only if the field is an active Multi Select, shall never throw, and shall be idempotent.

**Validates: Requirements 2.7, 2.8**

Property 5: Preservation - visibility rules and insights are unchanged

_For any_ visibility rule and any answer array, evaluating with the answer encoded from the array shall equal evaluating with the legacy JSON string, and unpacking an array for insights shall equal unpacking its legacy JSON string.

**Validates: Requirements 3.4, 3.5**

Property 6: Text formatting joins options without brackets

_For any_ array of strings, the formatter shall return the items joined with `", "`, and _for any_ string it shall return the string unchanged.

**Validates: Requirements 2.5, 2.6**

Property 7: Preservation - empty and hidden answers are omitted

_For any_ form state, `buildFormResponses` shall omit answers that are empty arrays, empty strings or belong to hidden fields, and every remaining `responseValue` shall be a string or an array of strings.

**Validates: Requirements 3.3**

## Fix Implementation

### Changes Required

#### Backend (`tiket-backend`)

**New file `src/utils/response-values.ts`** (pure functions, no I/O)

```ts
export type ResponseValue = string | string[];

/** True for an active Multi Select question (not saved with isMulti: false). */
export function isMultiSelectField(
  field: Pick<FormFieldDefinition, "fieldType" | "options">,
): boolean;

/** Parses a legacy encoding: JSON array of strings, else comma-separated. Trims, drops empties. */
export function parseLegacyList(value: string): string[];

/**
 * Write path. Multi Select: array -> trimmed non-empty items; string -> parseLegacyList.
 * Other types: string -> trimmed string; array -> HttpError(400, "Invalid answer for <label>.").
 */
export function normalizeResponseValue(
  field: FormFieldDefinition,
  value: ResponseValue,
): ResponseValue;

/** Read path. Never throws. Multi Select -> string[]; other types -> string. */
export function coerceStoredValue(
  field: Pick<FormFieldDefinition, "fieldType" | "options"> | undefined,
  raw: ResponseValue | null | undefined,
): ResponseValue;

/** Text contexts (email variables, pass tokens, receipt). Arrays join with ", ". */
export function formatResponseValue(
  value: ResponseValue | null | undefined,
): string;

/** Internal answers map for the condition evaluators. Arrays become a JSON string. */
export function encodeForConditions(value: ResponseValue): string;

/** Insights: one entry per option for arrays, existing parsing for strings. */
export function unpackValues(
  raw: ResponseValue | null | undefined,
  fieldType: string,
): string[];
```

**`src/utils/registration-validation.ts`**

- `FormResponse.responseValue` becomes `ResponseValue`.
- `validateFormResponses` normalizes each response first, builds the `answers` map with `encodeForConditions`, and uses the normalized array in place of the inline `JSON.parse` and comma-split block. Required, duplicate, choice, `allowCustom`, `min` and `max` checks keep their logic and messages. It now returns the normalized `FormResponse[]` (previously `void`), so callers that ignore the result keep working.
- New export `normalizeFormResponses(fields, responses)` performs unknown-field, duplicate-field and shape normalization only.

**`src/services/checkout.service.ts`**

- Use the normalized responses from `validateFormResponses` as `formResponsesForTicket`, then apply the existing hidden-field filter (answers map built with `encodeForConditions`).
- On the paths that skip validation (`complimentary` or `skipFormValidation`), call `normalizeFormResponses` so those registrations also store arrays.

**`src/_schemas/order.schema.ts`**

```ts
responseValue: {
  type: ["string", "array"],
  maxLength: 10000,                       // applies to strings
  maxItems: 100,                          // applies to arrays
  items: { type: "string", maxLength: 10000 },
},
```

A `type` union is used instead of `anyOf` because Fastify's default AJV runs with `coerceTypes: "array"`. With `anyOf: [string, array]`, whichever branch is tried first can coerce a plain string into a one-element array or the reverse. With a type union both shapes already satisfy the type, so nothing is coerced. `app.ts` already sets `allowUnionTypes: true`.

**`src/db/schema/forms.schema.ts`**: `TicketFormResponseItem.responseValue: string | string[]` (jsonb column, no DDL change).

**Readers**

| Reader                                                                 | Change                                                                                                                                                                     |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `controllers/attendee.controller.ts` `getAttendeeFormResponses`        | `value: coerceStoredValue(field, stored)`. A missing answer is `""` for other types and `[]` for Multi Select.                                                             |
| `controllers/attendee.controller.ts` insights                          | Replace the local `unpackValues` with the shared one. `parseFloat` for rating and number runs only on strings.                                                             |
| `_schemas/attendee.schema.ts`                                          | `getAttendeeFormResponsesSchema` item `value` becomes `anyOf: [{ type: "string" }, { type: "array", items: { type: "string" } }]`. Response serialization does not coerce. |
| `controllers/ticket.controller.ts`                                     | `value: formatResponseValue(stored)`. Schema stays `string`. Rows the migration skips already read as `A, B`.                                                              |
| `services/registration-info.service.ts`                                | Same as `ticket.controller.ts`. Schema stays `string`.                                                                                                                     |
| `controllers/email.controller.ts`, `services/notifications.service.ts` | `formMap` values use `formatResponseValue`, so `{{responses.<field>}}` renders `A, B`.                                                                                     |

**New migration `drizzle/0009_*.sql`** (custom, generated with `bunx --bun drizzle-kit generate --custom`; applied migrations are not edited)

For each `form_responses` row, rewrite `responses` so that every item whose field (looked up in `forms.fields` by `fieldId`) is an active Multi Select and whose `responseValue` is a JSON string that parses to an array of strings is replaced by that array.

- A `pg_temp` helper function wraps the `::jsonb` cast in an exception block. A malformed string leaves the item unchanged instead of aborting the migration.
- Item order and every other key are preserved (`jsonb_agg(... ORDER BY ordinality)`).
- It is idempotent. Values that are already arrays are skipped.
- Comma-separated legacy strings are left for `coerceStoredValue` at read time.
- There is no down migration. The change is data only and has no DDL.

#### Frontend (`tiket-frontend`)

- **`types/order.ts`**: `PurchaseFormResponse.responseValue: string | string[]`.
- **`app/[eventSlug]/components/RegistrationModal/functions/formUtils.ts`**: `buildFormResponses` returns `PurchaseFormResponse[]`. For an array value it returns `{ fieldId, responseValue: items }` with trimmed, non-empty items, and drops the answer when no items remain. String handling is unchanged. The internal `answers` map keeps `JSON.stringify` for the visibility evaluators.
- **`types/attendee.ts`**: `FormResponseItem.value: string | string[]`. **`types/operations.ts`**: `AttendeeFormResponseItem.value: string | string[]`.
- **New `components/ResponseAnswer/index.tsx` and `ResponseAnswer.module.css`** (presentational, no store or API imports):
  ```ts
  interface ResponseAnswerProps {
    value: string | string[];
    emptyLabel: string; // "(No answer provided)" or "—"
  }
  ```
  It renders a `<ul>` with one `<li>` per item for a non-empty array, the plain string otherwise, and `emptyLabel` for an empty string or empty array. Colors come from CSS variables in `app/globals.css`. No hex or rgb.
- **`app/edit/attendees/components/AttendeeDetailModal/index.tsx`**: keep the `file:` branch for strings only (`typeof resp.value === "string" && resp.value.startsWith("file:")`), otherwise render `<ResponseAnswer value={resp.value} emptyLabel="(No answer provided)" />`. This also removes the `resp.value.startsWith` call that would throw on an array.
- **`app/edit/operations/components/ApprovalsPanel/index.tsx`**: render `<ResponseAnswer value={item.value} emptyLabel="—" />` in place of `{item.value || "—"}`.

The pass page, `interpolatePassToken.ts` and the info page need no change because their endpoints still return strings.

### Data Models

```ts
// Stored in form_responses.responses (jsonb)
interface TicketFormResponseItem {
  fieldId: string;
  responseValue: string | string[]; // string[] only for an active multi_select
}

// GET /api/attendees/:eventId/:ticketId/form-responses
interface FormResponseItem {
  fieldId: string;
  label: string;
  fieldType: string;
  value: string | string[]; // string[] only for an active multi_select
}
```

Stored row before and after the migration:

```json
[{ "fieldId": "f1", "responseValue": "[\"React\",\"Bun\"]" }]
[{ "fieldId": "f1", "responseValue": ["React", "Bun"] }]
```

### Error Handling

| Condition                                                                               | Result                                                  |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Array sent for a non-Multi Select question (including `isMulti: false`)                 | 400 `{ "error": "Invalid answer for <label>." }`        |
| Array item is not a string, array longer than 100, or item longer than 10000 characters | 400 from Fastify schema validation                      |
| Duplicate options, unlisted option without `allowCustom`, `min` or `max` violated       | 400 `Invalid answer for <label>.` (unchanged messages)  |
| Required Multi Select answered with an empty array or blank items                       | 400 `<label> is required.`                              |
| Stored value cannot be parsed at read time                                              | Comma-split fallback, never throws                      |
| Migration meets a malformed string                                                      | Item left unchanged, migration continues                |
| `AttendeeDetailModal` receives an array `value`                                         | List rendered. The `file:` check runs only for strings. |

Errors keep the `{ "error": "string" }` shape and correct status codes.

## Testing Strategy

### Validation Approach

First show the failure on the unfixed code, then confirm the fix and preservation. Property tests use `fast-check` (add with `bun add -d fast-check`) through `bun test`, with at least 100 iterations per property. Each property test carries the tag `Feature: multi-select-array-responses, Property N: <text>`. Backend tests go in `tiket-backend/tests/`, frontend tests in the relevant `__tests__` folders (React Testing Library with Happy DOM).

### Exploratory Bug Condition Checking

**Goal**: Show the bug on the unfixed code before changing anything.

**Test Plan**:

- Frontend: call `buildFormResponses` with a Multi Select field and `["React","Bun"]`, and assert `responseValue` is an array. Fails on unfixed code (a string is returned).
- Frontend: render `AttendeeDetailModal` with a Multi Select answer and assert two list items and no `[` character. Fails on unfixed code.
- Backend: register through `POST /api/orders` with an array answer and assert the stored row holds an array. Fails on unfixed code (400 from schema validation, since the schema accepts only strings).

**Expected Counterexamples**:

- `buildFormResponses` returns `'["React","Bun"]'`.
- The modal text contains `["React","Bun"]`.
- Possible causes: string-typed wire contract (confirmed), frontend encoding (confirmed), per-reader decoding (confirmed).

### Fix Checking

**Goal**: For every input where `isBugCondition` holds, the fixed system produces the expected behavior.

**Pseudocode:**

```
FOR ALL X WHERE isBugCondition(X) DO
  request := buildFormResponses(X)
  ASSERT request.responseValue IS Array AND request.responseValue = trim(X.answer)
  stored := registerAndLoad(request)
  ASSERT stored.responseValue IS Array
  ASSERT getAttendeeFormResponses(stored).value = stored.responseValue
END FOR
```

### Preservation Checking

**Goal**: For every input where `isBugCondition` does not hold, behavior is unchanged.

**Pseudocode:**

```
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT F_original(X) = F_fixed(X)
END FOR
```

**Testing Approach**: Property-based testing fits because the pure functions have a large input space (field types, option sets, encodings).

**Test Cases**:

1. **Other field types**: string answers for every non-Multi Select type are stored as the same trimmed string; arrays are rejected.
2. **`isMulti: false`**: still validated and stored as a string.
3. **Conditions**: `equals`, `not_equals` and `in` results are the same for array and legacy encodings, and the existing `pools-and-conditions` tests pass unmodified.
4. **Insights**: `unpackValues` gives the same values for arrays and legacy strings.
5. **Hidden and empty answers**: omitted before and after.

### Unit Tests

- `normalizeResponseValue`, `parseLegacyList`, `coerceStoredValue`, `formatResponseValue` and `encodeForConditions` with fixed examples (empty array, blanks, a custom answer containing a comma, malformed JSON, `isMulti: false`).
- `ResponseAnswer`: array renders a list, string renders text, empty renders the label.
- `AttendeeDetailModal` and `ApprovalsPanel`: list rendering, `file:` download button (3.6), empty placeholders (3.7).

### Property-Based Tests

- Properties 1 to 7 above, one test per property, 100 or more iterations each.

### Integration Tests

- Backend, in the style of `commerce.integration.test.ts`: register with an array answer, then read the stored row (array), the form-responses endpoint (array), the pass endpoint (string `"A, B"`) and an email variable (`"A, B"`). Register with a legacy JSON-string answer and confirm it is stored as an array. Confirm an array for a single-select field returns 400. Confirm the response schema serializes both shapes without coercion. If `anyOf` serialization misbehaves, switch the response schema to a `type` union.
- Complimentary registration path: confirm arrays are stored when validation is skipped.
- Migration: seed a valid JSON-array string, a malformed string, a comma-separated string, an already-converted array and a non-Multi Select string that looks like an array. Run the migration twice and assert the expected rows and idempotence.
- Regression: `forms-jsonb`, `pools-and-conditions`, `foundation` and `commerce.integration` pass without edits, since the JSON-string form is still accepted (3.8).
- Quality gate from the repo root: `bun run typecheck`, `bun run lint`, `bun run test`.

## Risks and open items

- `fast-check` is a new dev dependency. If it is not wanted, the property tests can loop over generated tables instead.
- The migration must be run against a copy of production data first. Any item it skips is still handled by `coerceStoredValue`.
- Responses written by an older frontend during deployment arrive as strings and are normalized on write, so rollout order between frontend and backend does not matter. Deploy the backend first.
- Blank items inside a submitted array are trimmed but kept, so validation still rejects them (an existing test requires this). Blank items are dropped only for comma-separated input and on the read path.
