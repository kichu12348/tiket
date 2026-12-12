# Design: Mail provider plugins, compiled email bodies, plaintext organizer SMTP

## 1. Decisions (from the conversation)

| Topic | Decision |
| --- | --- |
| Platform mail | Plugin-style providers listed in one config file, tried in array order. Brevo free (300/day, resets midnight IST) first, Sender.net free (15,000/month) second. |
| Adapters | Each provider sets `adapter: "fetch"` (HTTP API via `fetch`) or `adapter: "smtp"` (SMTP settings, sent with nodemailer). Discriminated union, type checked. |
| Config | Validated and compiled once at startup. Nothing is re-checked per send. |
| Deferred mail | No `setTimeout`. Deferred jobs get `run_after`; the Cloudflare worker cron (`*/15 * * * *`, `POST /api/internal/sweep`) picks them up. |
| Queue | Keep the Postgres `delivery_jobs` table and LISTEN/NOTIFY. No BullMQ. |
| Organizer SMTP | Stored as plaintext JSONB, password included. No encryption, no `CREDENTIAL_ENCRYPTION_KEY`. The API never returns the password. |
| Email bodies | Compiled once (template save or batch send) to JSONB `{ html: string; variables: string[] }`, tokens left in place. Jobs and logs store `bodyId` + `vars`, not HTML. |
| Logs view | `/email` page, email tab, renders `html` + `vars` on the frontend. |
| Runtime | No `--smol`. Swap is already set up (2 GB). |
| Not doing | BullMQ, quota reserve for transactional mail, encryption, `--smol`. |

The app is in development. There is no production data to migrate.

## 2. Provider plugin API

### 2.1 Types (`tiket-backend/src/mail/types.ts`)

```ts
export interface MailAddress { email: string; name?: string }

export interface QuotaLimit {
  readonly max: number;            // positive integer
  readonly per: "day" | "month";
  readonly timeZone: string;       // IANA name, e.g. "Asia/Kolkata"
}

export interface OutgoingMail {
  from: MailAddress;
  to: MailAddress;
  subject: string;
  html: string;
  jobKey?: string;                 // delivery_jobs.key, for tracing in provider logs
}

export type SendResult =
  | { status: "sent"; providerMessageId?: string }
  | { status: "quota_exhausted" }                 // provider is full until its window resets
  | { status: "provider_error"; error: string }   // nothing was sent; try the next provider
  | { status: "rejected"; error: string }         // the message itself is invalid; fail the job
  | { status: "uncertain"; error: string };       // may have been sent; never resend automatically

export interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  auth: { user: string; pass: string };
}

interface ProviderBase {
  id: string;
  from: MailAddress;
  limits: readonly QuotaLimit[];
}
export type ProviderBaseOptions = ProviderBase;

export type MailProviderPlugin =
  | (ProviderBase & {
      adapter: "fetch";
      send: (mail: OutgoingMail, signal: AbortSignal) => Promise<SendResult>;
    })
  | (ProviderBase & { adapter: "smtp"; smtp: SmtpSettings });

export interface MailConfigInput {
  timeoutMs: number;
  providers: readonly MailProviderPlugin[];
}
```

### 2.2 Brevo factory (`tiket-backend/src/mail/providers/brevo.ts`)

```ts
const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";
const BREVO_SMTP = { host: "smtp-relay.brevo.com", port: 587, secure: false } as const;

export type BrevoOptions = ProviderBaseOptions &
  (
    | { adapter: "fetch"; apiKey: string }
    | { adapter: "smtp"; login: string; smtpKey: string }
  );

export function brevo(options: BrevoOptions): MailProviderPlugin {
  const { id, from, limits } = options;
  if (options.adapter === "smtp") {
    return {
      id, from, limits,
      adapter: "smtp",
      smtp: { ...BREVO_SMTP, auth: { user: options.login, pass: options.smtpKey } },
    };
  }
  const headers = {
    "api-key": options.apiKey,
    accept: "application/json",
    "content-type": "application/json",
  };
  return {
    id, from, limits,
    adapter: "fetch",
    async send(mail, signal) {
      let res: Response;
      try {
        res = await fetch(BREVO_API_URL, {
          method: "POST", headers, signal,
          body: JSON.stringify({
            sender: mail.from,
            to: [mail.to],
            subject: mail.subject,
            htmlContent: mail.html,
            ...(mail.jobKey ? { headers: { "X-Mailin-custom": mail.jobKey } } : {}),
          }),
        });
      } catch (error) {
        return classifyFetchFailure(error, signal);
      }
      if (res.status === 201 || res.status === 202) {
        const body = (await res.json()) as { messageId?: string };
        return { status: "sent", providerMessageId: body.messageId };
      }
      const detail = `Brevo ${res.status}: ${await res.text()}`;
      if (res.status === 402) return { status: "quota_exhausted" };
      if (res.status === 401 || res.status === 403 || res.status === 429 || res.status >= 500)
        return { status: "provider_error", error: detail };
      return { status: "rejected", error: detail };
    },
  };
}
```

Unverified: the status Brevo returns when the daily limit is used up. 402 is assumed. Confirm against Brevo's docs or a real response during implementation. A wrong guess degrades to `provider_error`, which still fails over.

`classifyFetchFailure(error, signal)` (`providers/fetch-errors.ts`): connection refused or DNS failure (`ECONNREFUSED`, `ENOTFOUND`, `EAI_AGAIN`) → `provider_error`. Timeout (signal aborted) or reset after the request was written → `uncertain`.

### 2.3 Other factories

- `senderNet(options)` (`providers/sender-net.ts`): same option shape as `brevo` (`fetch` with `apiKey`, or `smtp` with Sender.net's SMTP relay credentials). Endpoint, auth header, success codes and quota error codes come from Sender.net's API docs, checked during implementation.
- `smtp({ id, from, limits?, smtp })` (`providers/smtp.ts`): generic SMTP plugin. Used for organizer SMTP (no limits) and available for any SMTP provider.

### 2.4 Config file (`tiket-backend/src/mail/mail.config.ts`)

```ts
export default defineMailConfig({
  timeoutMs: 15_000,
  providers: [
    brevo({
      id: "brevo-free",
      adapter: "fetch",
      apiKey: process.env.BREVO_API_KEY ?? "",
      from: { email: process.env.EMAIL_FROM ?? "", name: process.env.EMAIL_FROM_NAME ?? "Tiket" },
      limits: [{ max: 300, per: "day", timeZone: "Asia/Kolkata" }],
    }),
    senderNet({
      id: "sender-free",
      adapter: "fetch",
      apiKey: process.env.SENDER_API_KEY ?? "",
      from: { email: process.env.EMAIL_FROM ?? "", name: process.env.EMAIL_FROM_NAME ?? "Tiket" },
      limits: [{ max: 15_000, per: "month", timeZone: "UTC" }],
    }),
  ],
});
```

`defineMailConfig` only types its argument (like Vite's `defineConfig`).

## 3. Startup compile (`tiket-backend/src/mail/define.ts`)

`compileMailConfig(input): CompiledMailConfig` runs once from `src/index.ts` before `app.listen`. A thrown error stops startup.

Validation:
- provider ids are unique, non-empty, and match `^[a-z0-9-]+$` (they are Redis key parts)
- every `max` is a positive integer; every `timeZone` is accepted by `Intl.DateTimeFormat`
- `from.email` is non-empty
- `NODE_ENV=production`: every provider has a non-empty API key or SMTP password, and at least one provider exists
- not production: providers with empty credentials are dropped; if none remain, a built-in console provider logs mail to stdout (today's dev fallback)

Output, frozen:

```ts
interface CompiledLimit {
  limit: QuotaLimit;
  windowKey(now: Date): string;   // "2026-12-12" (day) or "2026-12" (month), in limit.timeZone
  nextReset(now: Date): Date;     // next local midnight / first of next month, in limit.timeZone
}
interface CompiledProvider {
  id: string;
  from: MailAddress;
  limits: readonly CompiledLimit[];
  send(mail: OutgoingMail): Promise<SendResult>;  // timeout applied inside
}
interface CompiledMailConfig { providers: readonly CompiledProvider[] }
```

- One `Intl.DateTimeFormat` per limit, created here and reused.
- `fetch` adapter: `send` calls the plugin with `AbortSignal.timeout(timeoutMs)`.
- `smtp` adapter: one `nodemailer.createTransport()` per provider, created here, with `requireTLS: true`, connection and socket timeouts, and no `pool`. The transport holds no connection between sends. SMTP errors are mapped to `SendResult` by one shared function (auth or connect errors → `provider_error`, 5xx recipient errors → `rejected`, quota responses such as 452/550 with quota text → `quota_exhausted`, timeouts after DATA → `uncertain`).
- The compiled config is stored in a module variable with a getter (`getMailConfig()`), and a setter for tests.

## 4. Quota counters (`tiket-backend/src/mail/quota.ts`)

Key per provider, limit and window: `mailquota:{providerId}:{per}:{windowKey}`. TTL: seconds until `nextReset` plus one day.

- `reserve(provider, now)`: one Lua `EVAL` over all of the provider's keys. If any counter is already at `max`, it changes nothing and returns `full`. Otherwise it increments all and sets TTLs on new keys, then returns `ok`.
- `refund(provider, now)`: decrement after `provider_error` or `rejected` (nothing was sent).
- `markExhausted(provider, now)`: set every counter to its `max` (keeping TTL) after `quota_exhausted`, so the provider is skipped until reset.
- `sent` and `uncertain` keep the reservation.
- Redis unreachable: log a warning and send without counting. A provider over its real limit answers `quota_exhausted`, which still fails over.

Uses the existing Bun `RedisClient` from `src/utils/redis.ts` (`send("EVAL", ...)`, as `redis-lock.service.ts` does).

## 5. Router (`tiket-backend/src/mail/router.ts`)

`sendViaPlatform(mail): Promise<RouteOutcome>`:

```ts
type RouteOutcome =
  | { kind: "sent"; providerId: string; providerMessageId?: string }
  | { kind: "deferred"; runAfter: Date }          // every provider full
  | { kind: "retry"; error: string }              // every provider errored, nothing sent
  | { kind: "rejected"; error: string; providerId: string }
  | { kind: "uncertain"; error: string; providerId: string };
```

Walk providers in order: `reserve` → `send` → handle result as in §4. Continue to the next provider on `full`, `quota_exhausted` or `provider_error`. Stop on `sent`, `rejected` or `uncertain`. If every provider was full, return `deferred` with the earliest `nextReset`. If at least one errored, return `retry`.

Organizer SMTP (`email_connections` row for the event's organizer): sent only through `smtp()` built from that row, after the existing public-IPv4 DNS check, with the transport closed after the send. No fallback to the platform pool, because the sender address differs. No quota counting.

## 6. Compiled email bodies

### 6.1 Compiler (`packages/email-compiler`)

- `compileEmailTemplate(document: EmailDocumentJSON): CompiledEmail` where `CompiledEmail = { html: string; variables: string[] }`.
  - Same HTML as `compileEmailJsonToHtml` but with no data: tokens stay as `{{name}}`.
  - `{{ticket.qrCodeUrl}}` in a text node becomes `<img src="{{ticket.qrCodeUrl|url}}" ...>`, not the sample QR.
  - Tokens the compiler writes into `href` or `src` are emitted as `{{name|url}}`.
  - `variables`: unique token names found in `html`, without the `|url` suffix, sorted.
- `compileHtmlBody(html: string): CompiledEmail` for plain HTML bodies (pending/declined order emails, legacy string bodies).
- `renderCompiled(compiled: CompiledEmail, vars: Record<string, string>): string`: one regex pass over `html`.
  - `{{name}}` → `escapeHtml(vars[name] ?? "")`
  - `{{name|url}}` → the value if it parses as an `https:`, `http:` or `mailto:` URL, else `#`, then escaped
  - Unknown tokens render as empty strings.
- `extractVariables(text: string): string[]` for subjects.

### 6.2 Storage

- Server compiles; client HTML is never trusted.
- After compiling, the server runs `sanitizeEmailHtml` once on `html` and stores the result. Per-send sanitizing is removed. A test confirms sanitizing keeps `{{name}}` and `{{name|url}}` tokens intact.
- `email_bodies` rows are immutable and keyed by `sha256(html)` (unique), so identical bodies are stored once and old logs keep the body they were sent with.
- `vars` stored per job/log contain only keys listed in the body's `variables`.

## 7. Data model (migration `0010`)

- `email_connections`: drop `encrypted_config`; add `config jsonb not null` typed `OrganizerSmtpConfig { host; port; secure; username; password; fromEmail; fromName? }`.
- `email_bodies` (new): `id uuid pk`, `hash varchar(64) unique not null`, `content jsonb not null` typed `CompiledEmail`, `created_at`.
- `email_templates`: add `body_id uuid` FK → `email_bodies.id`. `body` (editor JSON) stays as the source of truth.
- `delivery_jobs`:
  - payload type becomes `{ recipientEmail; recipientName?; subject; bodyId; vars: Record<string, string>; templateId?; templateType?; organizerId? }` (subject is rendered at enqueue)
  - add `priority smallint not null default 1` (0 = OTP/confirmation/check-in, 1 = default, 2 = bulk)
  - add `run_after timestamptz not null default now()`
  - add `attempts integer not null default 0`
  - add `provider_id varchar(64)`
  - index on `(status, run_after, priority)`
  - existing rows are deleted by the migration (old payload shape, development data only)
- `email_logs`: drop `rendered_body`; add `body_id uuid` FK → `email_bodies.id`, `vars jsonb not null default '{}'`, `provider_id varchar(64)`.

## 8. Delivery job lifecycle (`processDeliveries`)

- Select `status = 'queued' AND run_after <= now()` ordered by `priority, run_after`, limit 50. Claim as today.
- Load the body row, `renderCompiled`, append the tracking pixel, send (organizer SMTP or `sendViaPlatform`).
- `sent` → job `sent` with `provider_id`; insert `email_logs` with `body_id`, `vars`, `provider_id`.
- `deferred` → back to `queued`, `run_after = runAfter`, `attempts` unchanged.
- `retry` → `attempts + 1`; below 5 → `queued` with `run_after = now + 15 min`; at 5 → `failed` and a failed log.
- `rejected` → `failed` and a failed log.
- `uncertain` → `uncertain` (as today).
- Batch sends insert jobs in chunks of 500 with `priority = 2`. Confirmation and check-in jobs use `priority = 0`.
- OTP and password emails (`password.service.ts`) are sent directly through `sendViaPlatform`; `deferred` or `retry` becomes `HttpError(503, ...)`.

## 9. Frontend: email logs (`/email` page, email tab)

- The log detail shows the email by calling `renderCompiled(body, vars)` from `@tiket/email-compiler`, cleaning the result with `isomorphic-dompurify`, and rendering it in a sandboxed `<iframe sandbox="" srcDoc=...>`.
- The API returns `body: CompiledEmail` and `vars` instead of `renderedBody`. Component/hook/api split follows `AGENTS.md`.

## 10. Open points

- Brevo's quota-exceeded status code (402 assumed).
- Sender.net transactional API details (endpoint, auth, codes).
- Exact files for the `/email` email tab are located in task 8.1.

## 11. As built (differences from the sections above)

- `sendMail(message, eventId?, key?)` in `mail.service.ts` returns `{ outcome: RouteOutcome; viaOrganizer: boolean }`. `deliverMail` wraps it and throws for callers that wait (503 for platform failures, 502 with the SMTP server's own error for an organizer account). `processDeliveries` and `sendEmail` use `sendMail`.
- `GET /api/emails/events/:eventId/logs` returns `{ logs, analytics, bodies }`. Each log carries `bodyId` and `vars`; `bodies` maps each id to its `{ html, variables }` once. The frontend joins them in `utils/emailLogBodies.ts` so logs that share a body share one object.
- Outside production, `getMailConfig()` compiles a console-only config when none was installed, so tests and scripts never reach a real provider. In production a missing config throws.
- `processDeliveries` compares `run_after` with the database's `now()`, not the app's clock. The app and database run on different machines, and a clock difference of a few seconds would otherwise skip jobs inserted by the column default.
- The platform provider list is validated at startup: in production every listed provider needs credentials, so the server will not start with `SENDER_API_KEY` empty.
- Brevo returns 402 "Not enough credit" per Brevo's API reference. Sender's documentation names no code for an exhausted monthly allowance, so its monthly limit is counted by our own Redis counter only.
- Migration 0010 was produced in two drizzle-kit steps (adds, then drops) because drizzle-kit asks an interactive rename question when a table both gains and loses columns. The two were merged into one file and one snapshot.
