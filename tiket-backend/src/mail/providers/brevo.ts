import type {
  MailProviderPlugin,
  ProviderBaseOptions,
  SendResult,
} from "../types";
import { classifyFetchFailure } from "./fetch-errors";

// https://developers.brevo.com/docs/send-a-transactional-email
const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";
const BREVO_SMTP = {
  host: "smtp-relay.brevo.com",
  port: 587,
  secure: false,
} as const;

export type BrevoOptions = ProviderBaseOptions &
  (
    | { adapter: "fetch"; apiKey: string }
    | { adapter: "smtp"; login: string; smtpKey: string }
  );

/**
 * Brevo's own answers to POST /v3/smtp/email: 201 or 202 means accepted,
 * 402 means "not enough credit" (Brevo's API reference), 401 and 403 mean a bad
 * key, 429 a rate limit, 400 an invalid message. A daily-limit rejection may
 * arrive under a different code. That still fails over, because every other
 * 4xx we do not recognise as a bad message is a provider_error.
 */
export function brevo(options: BrevoOptions): MailProviderPlugin {
  const { id, from, limits } = options;

  if (options.adapter === "smtp") {
    return {
      id,
      from,
      limits,
      configured: options.login !== "" && options.smtpKey !== "",
      adapter: "smtp",
      smtp: {
        ...BREVO_SMTP,
        auth: { user: options.login, pass: options.smtpKey },
      },
    };
  }

  // Built once when the config is compiled, then reused for every send.
  const headers = {
    "api-key": options.apiKey,
    accept: "application/json",
    "content-type": "application/json",
  };

  return {
    id,
    from,
    limits,
    configured: options.apiKey !== "",
    adapter: "fetch",
    async send(mail, signal): Promise<SendResult> {
      let response: Response;
      try {
        response = await fetch(BREVO_API_URL, {
          method: "POST",
          headers,
          signal,
          body: JSON.stringify({
            sender: mail.from,
            to: [mail.to],
            subject: mail.subject,
            htmlContent: mail.html,
            ...(mail.jobKey
              ? { headers: { "X-Mailin-custom": mail.jobKey } }
              : {}),
          }),
        });
      } catch (error) {
        return classifyFetchFailure(error, signal);
      }

      if (response.status === 201 || response.status === 202) {
        const body = (await response.json().catch(() => ({}))) as {
          messageId?: string;
        };
        return { status: "sent", providerMessageId: body.messageId };
      }

      const detail = `Brevo ${response.status}: ${(await response.text().catch(() => "")).slice(0, 300)}`;
      if (response.status === 402) return { status: "quota_exhausted" };
      if (response.status === 400) return { status: "rejected", error: detail };
      // A 4xx we cannot place says more about our account than the message.
      return { status: "provider_error", error: detail };
    },
  };
}
