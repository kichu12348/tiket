import { createHash } from "node:crypto";
import nodemailer from "nodemailer";
import type {
  MailProviderPlugin,
  OutgoingMail,
  ProviderBaseOptions,
  QuotaLimit,
  SendResult,
  SmtpSettings,
} from "../types";

export type SmtpOptions = Omit<ProviderBaseOptions, "limits"> & {
  limits?: readonly QuotaLimit[];
  smtp: SmtpSettings;
};

/** A provider that speaks plain SMTP. Used for organizer accounts and any SMTP-only service. */
export function smtp(options: SmtpOptions): MailProviderPlugin {
  return {
    id: options.id,
    from: options.from,
    limits: options.limits ?? [],
    configured: options.smtp.auth.user !== "" && options.smtp.auth.pass !== "",
    adapter: "smtp",
    smtp: options.smtp,
  };
}

/** SMTP commands that run before the message body, so a failure there sent nothing. */
const BEFORE_DATA_COMMANDS = new Set([
  "CONN",
  "EHLO",
  "HELO",
  "STARTTLS",
  "AUTH PLAIN",
  "AUTH LOGIN",
  "AUTH XOAUTH2",
  "MAIL FROM",
]);
const AUTH_COMMANDS = new Set(["AUTH PLAIN", "AUTH LOGIN", "AUTH XOAUTH2"]);
const QUOTA_PATTERN =
  /quota|daily (?:sending )?limit|sending limit|rate limit|too many (?:messages|emails|recipients)|limit exceeded/i;

interface SmtpErrorFields {
  message: string;
  command?: string;
  responseCode?: number;
  response?: string;
}

function readError(error: unknown): SmtpErrorFields {
  if (typeof error !== "object" || error === null) {
    return { message: "SMTP send failed." };
  }
  const fields = error as Record<string, unknown>;
  return {
    message:
      typeof fields.message === "string" ? fields.message : "SMTP send failed.",
    command: typeof fields.command === "string" ? fields.command : undefined,
    responseCode:
      typeof fields.responseCode === "number" ? fields.responseCode : undefined,
    response: typeof fields.response === "string" ? fields.response : undefined,
  };
}

/** Turns a nodemailer error into one of the shared `SendResult` outcomes. */
export function mapSmtpError(error: unknown): SendResult {
  const { message, command, responseCode, response } = readError(error);
  const text = response ?? message;
  const isServerAnswer = responseCode !== undefined && responseCode >= 400;

  if (isServerAnswer && QUOTA_PATTERN.test(text)) {
    return { status: "quota_exhausted" };
  }
  if (command && AUTH_COMMANDS.has(command)) {
    return { status: "provider_error", error: message };
  }
  if (
    isServerAnswer &&
    responseCode >= 500 &&
    (command === "RCPT TO" || command === "DATA" || command === ".")
  ) {
    return { status: "rejected", error: message };
  }
  if (command && BEFORE_DATA_COMMANDS.has(command)) {
    return { status: "provider_error", error: message };
  }
  if (command === "RCPT TO") {
    return { status: "provider_error", error: message };
  }
  return { status: "uncertain", error: message };
}

/** A stable Message-ID, so a retried job reuses the same id and receivers can drop the copy. */
function messageIdFor(jobKey: string): string {
  const hex = createHash("sha256").update(jobKey).digest("hex");
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  return `<${id}@tiket.local>`;
}

function formatAddress(address: { email: string; name?: string }) {
  return address.name
    ? { name: address.name, address: address.email }
    : address.email;
}

export interface SmtpSender {
  send(mail: OutgoingMail): Promise<SendResult>;
  close(): void;
}

export interface SmtpSenderOptions {
  settings: SmtpSettings;
  timeoutMs: number;
  /**
   * Connect to this address instead of resolving `settings.host` again. The TLS
   * certificate is still checked against `settings.host`.
   */
  connectAddress?: string;
}

/**
 * One nodemailer transport. It is not pooled, so it holds no connection between
 * sends: each send opens a connection and closes it. TLS is always required and
 * certificates are always checked.
 */
export function createSmtpSender(options: SmtpSenderOptions): SmtpSender {
  const { settings, timeoutMs, connectAddress } = options;
  const transport = nodemailer.createTransport({
    host: connectAddress ?? settings.host,
    port: settings.port,
    secure: settings.secure,
    requireTLS: true,
    tls: { servername: settings.host },
    auth: { user: settings.auth.user, pass: settings.auth.pass },
    connectionTimeout: Math.min(timeoutMs, 10_000),
    greetingTimeout: Math.min(timeoutMs, 10_000),
    socketTimeout: timeoutMs,
  });

  return {
    async send(mail) {
      try {
        const info = await transport.sendMail({
          from: formatAddress(mail.from),
          to: formatAddress(mail.to),
          subject: mail.subject,
          html: mail.html,
          ...(mail.jobKey ? { messageId: messageIdFor(mail.jobKey) } : {}),
        });
        return { status: "sent", providerMessageId: info.messageId };
      } catch (error) {
        return mapSmtpError(error);
      }
    },
    close() {
      transport.close();
    },
  };
}
