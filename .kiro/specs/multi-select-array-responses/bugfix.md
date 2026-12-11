# Bugfix Requirements Document

## Introduction

When a guest answers a Multi Select registration question with more than one option, the answer is saved as a JSON-encoded string such as `"[\"React\",\"Bun\"]"`. The registration form already holds the answer as an array, but `buildFormResponses` stringifies it before it is sent, and the backend stores that string in `form_responses.responses[].responseValue`. Every reader then receives the raw string. The attendee detail modal (and the Pending Approvals panel) prints the brackets and quotes literally instead of showing a list.

The fix stores a Multi Select answer as a real string array end to end (request body, database, API responses) and renders it as a list in the attendee views. Answers for all other question types stay plain strings.

## Bug Analysis

### Current Behavior (Defect)

A Multi Select answer travels and is stored as a stringified JSON array. Consumers either print it verbatim or each re-parse it with their own ad hoc logic.

1.1 WHEN a guest submits a Multi Select answer with one or more selected options THEN the system sends and stores `responseValue` as a JSON-encoded string (for example `"[\"React\",\"Bun\"]"`) instead of an array.

1.2 WHEN an organizer opens an attendee in the attendee detail modal and expands "Registration Form Answers" for a Multi Select question THEN the system displays the raw string including brackets and quotes (for example `["React","Bun"]`) instead of a list of the selected options.

1.3 WHEN an organizer opens a pending attendee's registration answers in the Pending Approvals panel for a Multi Select question THEN the system displays the raw stringified array instead of a list.

1.4 WHEN an older client submits a Multi Select answer as a comma-separated string THEN the system stores that string as-is, so stored Multi Select answers have no single shape.

1.5 WHEN a registration confirmation email, ticket email or pass token (`{{responses.<field>}}`) includes a Multi Select answer THEN the system inserts the raw stringified array into the text.

1.6 WHEN a guest views the registration receipt on the info page or the ticket pass details for a Multi Select question THEN the system shows the raw stringified array.

### Expected Behavior (Correct)

2.1 WHEN a guest submits a Multi Select answer with one or more selected options THEN the system SHALL send `responseValue` as an array of strings, and SHALL store it in `form_responses.responses` as an array of strings.

2.2 WHEN an organizer expands "Registration Form Answers" in the attendee detail modal for a Multi Select question THEN the system SHALL display each selected option as its own item in a list.

2.3 WHEN an organizer opens a pending attendee's registration answers in the Pending Approvals panel for a Multi Select question THEN the system SHALL display each selected option as its own item in a list.

2.4 WHEN a Multi Select answer arrives as a JSON-encoded array string or a comma-separated string from an older client THEN the system SHALL validate it and SHALL store it as an array of strings.

2.5 WHEN a registration email, ticket email or pass token includes a Multi Select answer THEN the system SHALL insert the selected options joined as `"Option A, Option B"`.

2.6 WHEN a guest views the registration receipt on the info page or the ticket pass details for a Multi Select question THEN the system SHALL show the selected options as a readable comma-separated list or list items, without brackets or quotes.

2.7 WHEN existing `form_responses` rows contain a Multi Select answer stored as a stringified array THEN the system SHALL convert it to an array of strings, through a data migration for valid JSON arrays and through read-time normalization for any value the migration cannot convert.

2.8 WHEN the attendee form-responses API returns a Multi Select answer THEN the system SHALL return `value` as an array of strings, and SHALL return `value` as a string for every other question type.

2.9 WHEN a Multi Select answer is submitted as an array THEN the system SHALL apply the same validation as before (required, unique options, listed choices or an allowed custom answer, `min` and `max` counts).

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a guest answers a Select (`single_select`), text, long text, email, phone, number, URL, rating, checkbox or date/time question THEN the system SHALL CONTINUE TO send, store and display the answer as a plain string.

3.2 WHEN a Multi Select question was saved with `isMulti: false` THEN the system SHALL CONTINUE TO treat it as a single-answer question with a string value.

3.3 WHEN a Multi Select answer is empty or the question is hidden by a visibility rule THEN the system SHALL CONTINUE TO omit it from the stored responses.

3.4 WHEN visibility, require or hide rules reference a Multi Select question THEN the system SHALL CONTINUE TO evaluate them with the same results for `equals`, `not_equals`, `in` and `contains`.

3.5 WHEN event insights compute the answer distribution for a Multi Select question THEN the system SHALL CONTINUE TO count each selected option once, with the same percentages and totals.

3.6 WHEN a file-upload answer (value beginning with `file:`) is shown in the attendee detail modal THEN the system SHALL CONTINUE TO render the "Download file" button.

3.7 WHEN a question has no answer THEN the system SHALL CONTINUE TO show "(No answer provided)" in the attendee detail modal and "—" in the Pending Approvals panel.

3.8 WHEN pricing, capacity, payment verification and permission checks run for an order THEN the system SHALL CONTINUE TO be enforced by the server exactly as before.
