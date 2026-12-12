# Implementation Plan

## Overview

Tasks run in order: shared compiler first, then the schema and migration, then the provider plugin module, then the backend wiring, then the frontend log view, then the quality gate. Section numbers (§) refer to `design.md`.

## Tasks

- [x] 1. Compile email bodies with tokens in `@tiket/email-compiler`
  - [x] 1.1 Add `CompiledEmail` and `compileEmailTemplate(document)` to `packages/email-compiler/src`
    - Reuse the existing node compiler without interpolation so `{{tokens}}` stay in the output
    - Emit tokens written into `href`/`src` as `{{name|url}}`; turn `{{ticket.qrCodeUrl}}` in text into `<img src="{{ticket.qrCodeUrl|url}}" ...>` instead of the sample QR
    - Collect `variables` (unique, sorted, without `|url`)
    - Leave `compileEmailJsonToHtml` working for the editor preview
    - _Design: §6.1_
  - [x] 1.2 Add `compileHtmlBody(html)`, `extractVariables(text)` and `renderCompiled(compiled, vars)`
    - `renderCompiled`: one regex pass; `escapeHtml` every value; `|url` values allowed only for `https:`, `http:`, `mailto:` else `#`; unknown tokens render empty
    - Export everything from `src/index.ts`
    - _Design: §6.1_
  - [x] 1.3 Tests in `packages/email-compiler/tests/`
    - Tokens preserved, `variables` correct, QR token kept as a placeholder
    - `renderCompiled` escapes `<script>` and quotes in values, blocks `javascript:` in `|url`, renders unknown tokens empty
    - Output of `compileEmailTemplate` + `renderCompiled` matches `compileEmailJsonToHtml` for the default templates when values contain no HTML
    - _Design: §6.1_

- [x] 2. Schema and migration
  - [x] 2.1 Update `tiket-backend/src/db/schema/emails.schema.ts` (and `src/db/types.ts` if types are exported there)
    - `email_connections.config` JSONB typed `OrganizerSmtpConfig`; remove `encrypted_config`
    - New `email_bodies` table; `email_templates.body_id`; new `delivery_jobs` columns, payload type and index; `email_logs.body_id`, `vars`, `provider_id`, remove `rendered_body`
    - _Design: §7_
  - [x] 2.2 Generate migration `0010` with `bunx --bun drizzle-kit generate --config ./drizzle.config.ts` from `tiket-backend`
    - Review the SQL; add `DELETE FROM delivery_jobs` before the payload change (development data only)
    - Do not edit migrations `0000` to `0009`
    - Read the `tiket-testing-and-migration-gotchas` memory before this task
    - _Design: §7_

- [x] 3. Provider plugin module `tiket-backend/src/mail/`
  - [x] 3.1 `types.ts` with the types in §2.1
    - _Design: §2.1_
  - [x] 3.2 `providers/fetch-errors.ts` with `classifyFetchFailure(error, signal)`
    - _Design: §2.2_
  - [x] 3.3 `providers/brevo.ts`
    - Confirm Brevo's quota-exceeded response (402 assumed) from Brevo's API docs; note the source in a code comment
    - _Design: §2.2_
  - [x] 3.4 `providers/sender-net.ts`
    - Look up Sender.net's transactional API (endpoint, auth header, success and quota codes) and SMTP relay settings; note the source in a code comment
    - _Design: §2.3_
  - [x] 3.5 `providers/smtp.ts` generic `smtp()` factory and the shared SMTP error mapper
    - _Design: §2.3, §3_
  - [x] 3.6 `define.ts`: `defineMailConfig`, `compileMailConfig`, `getMailConfig`, test setter, dev console provider
    - Validation rules, cached `Intl.DateTimeFormat` per limit, `windowKey` and `nextReset`, one nodemailer transport per SMTP provider
    - _Design: §3_
  - [x] 3.7 `mail.config.ts` and env
    - Add `BREVO_API_KEY`, `SENDER_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME` to `tiket-backend/.env.example`
    - Remove `CREDENTIAL_ENCRYPTION_KEY` and the old platform `EMAIL_SMTP_*` variables from `.env.example` and `.env.test`
    - _Design: §2.4_
  - [x] 3.8 `quota.ts`: `reserve`, `refund`, `markExhausted` with one Lua script each, fail-open when Redis is unreachable
    - _Design: §4_
  - [x] 3.9 `router.ts`: `sendViaPlatform(mail)` returning `RouteOutcome`
    - _Design: §5_
  - [x] 3.10 Tests in `tiket-backend/tests/`
    - `compileMailConfig`: duplicate id, bad id, bad timezone, non-integer `max`, empty key in production, dropped providers and console fallback in development
    - `windowKey`/`nextReset`: around midnight IST (18:29 and 18:30 UTC) and across a month boundary in UTC
    - `brevo` with a mocked `fetch`: 201, 402, 401, 429, 500, 400, network refused, timeout
    - Quota scripts against a fake or test Redis: reserve to `max`, refund, markExhausted, multi-limit provider
    - Router: Brevo full → Sender.net used; both full → `deferred` with the earliest reset; `provider_error` then `sent`; `rejected` and `uncertain` stop the walk
    - _Design: §2–§5_

- [x] 4. Plaintext organizer SMTP
  - [x] 4.1 Rewrite `tiket-backend/src/services/mail.service.ts`
    - Remove all `node:crypto` cipher code and `encryptionKey()`
    - `getStoredMailConfig` and `saveMailConfig` read and write `config` JSONB; keep "reuse existing password when omitted"
    - Organizer sends use `smtp()` from §2.3 after the existing public-IPv4 DNS check; close the transport after the send
    - Replace `configFor` and the env SMTP fallback with the router from task 3.9
    - _Design: §5, §7_
  - [x] 4.2 Check `src/controllers/connections.controller.ts` and its schema in `src/_schemas/`
    - The GET response never includes the password; keep the schema in sync
    - _Design: §1_
  - [x] 4.3 Tests: save and read config, password kept when omitted, password absent from GET, private-IP host rejected
    - _Design: §1, §5_

- [x] 5. Compile templates on save
  - [x] 5.1 Add `tiket-backend/src/services/email-body.service.ts`
    - `storeCompiledBody(tx, compiled)`: sanitize `html` with `sanitizeEmailHtml`, hash it, upsert into `email_bodies`, return the id
    - `compileAndStoreTemplate(tx, document)` and `compileAndStoreHtml(tx, html)`
    - _Design: §6.2_
  - [x] 5.2 Use it in template create/update in `src/controllers/email.controller.ts` and in `seedDefaultTemplatesForEvent` in `src/utils/emailService.ts`
    - _Design: §6.2_
  - [x] 5.3 Tests
    - `sanitizeEmailHtml` keeps `{{name}}` and `{{name|url}}` tokens
    - Saving the same template twice reuses one `email_bodies` row; editing creates a new row and old logs keep the old `body_id`
    - _Design: §6.2_

- [x] 6. Delivery pipeline
  - [x] 6.1 `enqueueOrderEmail` and `enqueueCheckInEmail` in `src/services/notifications.service.ts`
    - Store `bodyId` + `vars` (only the body's `variables`), rendered subject, `priority = 0`
    - Pending and declined emails go through `compileAndStoreHtml`
    - _Design: §7, §8_
  - [x] 6.2 Batch send in `src/controllers/email.controller.ts`
    - Compile the body once, build `vars` per recipient, insert jobs in chunks of 500 with `priority = 2`
    - _Design: §8_
  - [x] 6.3 `processDeliveries`
    - Filter on `run_after <= now()`, order by `priority, run_after`
    - Render with `renderCompiled`, append the tracking pixel, no per-send sanitize
    - Handle `sent`, `deferred`, `retry`, `rejected`, `uncertain` as in §8; logs store `body_id`, `vars`, `provider_id`
    - _Design: §8_
  - [x] 6.4 Other senders
    - `sendEmail` in `src/utils/emailService.ts`, the email log resend endpoint in `src/controllers/email.controller.ts`, and `src/services/password.service.ts` (OTP via `sendViaPlatform`; `deferred`/`retry` → `HttpError(503, ...)`)
    - Remove remaining uses of `renderedBody`
    - _Design: §8_
  - [x] 6.5 Tests
    - Job deferred when both providers are full, picked up by a sweep after `run_after`
    - `retry` increments `attempts` and fails at 5
    - Confirmation (priority 0) is processed before bulk (priority 2)
    - Batch of 1,200 recipients inserts 3 chunks
    - _Design: §8_

- [x] 7. Startup wiring
  - [x] 7.1 Call `compileMailConfig(mailConfig)` in `tiket-backend/src/index.ts` before `app.listen`; log the enabled provider ids (never keys)
  - [x] 7.2 Outside production, `getMailConfig()` falls back to a console-only config, so existing suites never reach a real provider
  - _Design: §3_

- [x] 8. Frontend email logs view
  - [x] 8.1 Locate the `/email` page email tab, its hook, `api/` wrapper and types; update the log types to `body: CompiledEmail` and `vars`
    - Name the files read in the task report
    - _Design: §9_
  - [x] 8.2 Render the email with `renderCompiled` + `isomorphic-dompurify` in a sandboxed `<iframe srcDoc>`
    - Rendering logic in a hook or `functions/`, UI in a `PascalCase/index.tsx` component with a `.module.css` using only CSS variables
    - _Design: §9_
  - [x] 8.3 Tests with React Testing Library + Happy DOM
    - Values are filled in, a `<script>` value is escaped, a missing variable renders empty
    - _Design: §9_

- [x] 9. Quality gate from the repo root
  - `bun run typecheck`, `bun run lint`, `bun run test` all exit 0

- [x] 10. Final checkpoint
  - Ensure all tests pass and ask the user if questions arise.

## Notes

- Use only `bun` and `bunx`. No `any` or `as any`. Use `import type` for types. Never edit an applied migration. Never skip or disable tests or lint rules.
- API keys and organizer passwords must never be logged.
- The migration deletes existing `delivery_jobs` rows. This is acceptable only because the app has no production data.
- Deferred mail goes out within 15 minutes of a quota reset (worker cron interval). New jobs still go out immediately via LISTEN/NOTIFY.
- Task 9 result: `bun run typecheck` and `bun run lint` exit 0. `bun run test` runs the email-compiler (26), backend (545) and frontend (856) suites with 0 failures, then stops because the root script filters `worker` while the package is named `tiket-worker` (pre-existing: "No workspace packages matched the filter"). `bun --filter tiket-worker test` passes (7).
- `tests/email-info-url.test.ts` now restores `FRONTEND_URL`. It left the variable set, which made 6 realtime-pubsub tests fail in a full backend run.
- `tests/mail-delivery.integration.test.ts` runs against PostgreSQL with `RUN_INTEGRATION=1` and a local database whose name contains "evaluation". It passed (8 tests) on a throwaway database migrated from scratch, which also proves migration 0010 applies.
- Migration 0010 is in `tiket-backend/drizzle/`, which is gitignored: commit it with `git add -f`.
