import type {
  MailProviderPlugin,
  ProviderBaseOptions,
  SendResult,
} from "../types";
import { classifyFetchFailure } from "./fetch-errors";

// https://api.sender.net/transactional-campaigns/send-transactional/
const SENDER_API_URL = "https://api.sender.net/v2/message/send";
// https://www.sender.net/help/transactional-emails/common-transactional-issues/
const SENDER_SMTP = {
  host: "smtp.sender.net",
  port: 587,
  secure: false,
} as const;

export type SenderNetOptions = ProviderBaseOptions &
  (
    | { adapter: "fetch"; apiKey: string }
    | { adapter: "smtp"; user: string; password: string }
  );

/**
 * Sender answers POST /v2/message/send with a 2xx when it accepts the message,
 * 401 for a missing or invalid token, 400 or 422 for an invalid request, and
 * 429 when the per-minute limit is passed. Sender's documentation does not name
 * a code for an exhausted monthly allowance, so that case is tracked by our own
 * counter and anything else unexpected is a provider_error.
 */
export function senderNet(options: SenderNetOptions): MailProviderPlugin {
  const { id, from, limits } = options;

  if (options.adapter === "smtp") {
    return {
      id,
      from,
      limits,
      configured: options.user !== "" && options.password !== "",
      adapter: "smtp",
      smtp: {
        ...SENDER_SMTP,
        auth: { user: options.user, pass: options.password },
      },
    };
  }

  const headers = {
    authorization: `Bearer ${options.apiKey}`,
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
        response = await fetch(SENDER_API_URL, {
          method: "POST",
          headers,
          signal,
          body: JSON.stringify({
            from: mail.from,
            to: mail.to,
            subject: mail.subject,
            html: mail.html,
            ...(mail.jobKey ? { headers: { "X-Tiket-Job": mail.jobKey } } : {}),
          }),
        });
      } catch (error) {
        return classifyFetchFailure(error, signal);
      }

      if (response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          data?: { id?: string | number };
        };
        const messageId = body.data?.id;
        return {
          status: "sent",
          providerMessageId:
            messageId === undefined ? undefined : String(messageId),
        };
      }

      const detail = `Sender ${response.status}: ${(await response.text().catch(() => "")).slice(0, 300)}`;
      if (response.status === 400 || response.status === 422) {
        return { status: "rejected", error: detail };
      }
      return { status: "provider_error", error: detail };
    },
  };
}
