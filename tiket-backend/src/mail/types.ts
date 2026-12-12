export interface MailAddress {
  email: string;
  name?: string;
}

/** At most `max` messages per calendar `day` or `month` in `timeZone`. */
export interface QuotaLimit {
  readonly max: number;
  readonly per: "day" | "month";
  /** IANA time zone name, for example "Asia/Kolkata". */
  readonly timeZone: string;
}

export interface OutgoingMail {
  from: MailAddress;
  to: MailAddress;
  subject: string;
  html: string;
  /** `delivery_jobs.key`, sent along so a message can be found in the provider's logs. */
  jobKey?: string;
}

export type SendResult =
  /** The provider accepted the message. */
  | { status: "sent"; providerMessageId?: string }
  /** The provider is full until its window resets. Nothing was sent. */
  | { status: "quota_exhausted" }
  /** Nothing was sent and another provider may succeed (bad key, rate limit, outage). */
  | { status: "provider_error"; error: string }
  /** The message itself is invalid. No provider will accept it. */
  | { status: "rejected"; error: string }
  /** The message may have been sent. Never resend automatically. */
  | { status: "uncertain"; error: string };

export interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  auth: { user: string; pass: string };
}

export interface ProviderBaseOptions {
  /** Stable name. Quota counters are keyed by it, so renaming resets the count. */
  id: string;
  from: MailAddress;
  limits: readonly QuotaLimit[];
}

interface ProviderPluginBase extends ProviderBaseOptions {
  /** False when a key or password is empty, so the provider cannot send. */
  configured: boolean;
}

export type MailProviderPlugin =
  | (ProviderPluginBase & {
      adapter: "fetch";
      send: (mail: OutgoingMail, signal: AbortSignal) => Promise<SendResult>;
    })
  | (ProviderPluginBase & { adapter: "smtp"; smtp: SmtpSettings });

/** What a caller supplies for a send. The provider adds its own `from`. */
export type MailMessage = Omit<OutgoingMail, "from">;

export interface MailConfigInput {
  /** How long one send may take before it is treated as timed out. */
  timeoutMs: number;
  /** Tried in this order. Put the provider whose allowance expires first at the top. */
  providers: readonly MailProviderPlugin[];
}
