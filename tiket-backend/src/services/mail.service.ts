import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import db from "@db";
import { emailConnections, events, type OrganizerSmtpConfig } from "@db/schema";
import { eq } from "drizzle-orm";
import { createSmtpSender } from "../mail/providers/smtp";
import { sendViaPlatform, type RouteOutcome } from "../mail/router";
import type { SendResult } from "../mail/types";
import { HttpError } from "../utils/errors";

/** Provider id recorded for mail sent through an organizer's own SMTP account. */
export const ORGANIZER_PROVIDER_ID = "organizer-smtp";
const ORGANIZER_TIMEOUT_MS = 15_000;

export type SmtpConfigInput = Omit<OrganizerSmtpConfig, "password"> & {
  password?: string;
};

export async function getStoredMailConfig(
  userId: string,
): Promise<OrganizerSmtpConfig | null> {
  const [row] = await db
    .select({ config: emailConnections.config })
    .from(emailConnections)
    .where(eq(emailConnections.userId, userId));
  return row?.config ?? null;
}

export async function saveMailConfig(userId: string, input: SmtpConfigInput) {
  let password = input.password;
  if (!password) {
    const existing = await getStoredMailConfig(userId);
    if (!existing?.password) {
      throw new HttpError(400, "Password is required for new SMTP connection.");
    }
    password = existing.password;
  }
  const config: OrganizerSmtpConfig = {
    host: input.host,
    port: input.port,
    secure: input.secure,
    username: input.username,
    password,
    fromEmail: input.fromEmail,
    fromName: input.fromName,
  };
  await db
    .insert(emailConnections)
    .values({ userId, config })
    .onConflictDoUpdate({ target: emailConnections.userId, set: { config } });
}

/** The organizer's own SMTP account for this event, if they connected one. */
async function organizerConfigFor(
  eventId: string,
): Promise<OrganizerSmtpConfig | null> {
  const [row] = await db
    .select({ config: emailConnections.config })
    .from(events)
    .innerJoin(
      emailConnections,
      eq(emailConnections.userId, events.organizationId),
    )
    .where(eq(events.id, eventId));
  return row?.config ?? null;
}

const BLOCKED_ADDRESS =
  /^(0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|198\.(18|19)\.|22[4-9]\.|2[3-5]\d\.)/;

function isBlockedAddress(address: string): boolean {
  return address.includes(":") || BLOCKED_ADDRESS.test(address);
}

export interface MailRequest {
  recipientEmail: string;
  recipientName?: string;
  subject: string;
  body: string;
}

export interface DeliveryResult {
  outcome: RouteOutcome;
  /** True when the organizer's own SMTP account was used instead of the platform providers. */
  viaOrganizer: boolean;
}

function organizerOutcome(result: SendResult): RouteOutcome {
  switch (result.status) {
    case "sent":
      return {
        kind: "sent",
        providerId: ORGANIZER_PROVIDER_ID,
        providerMessageId: result.providerMessageId,
      };
    case "quota_exhausted":
      return {
        kind: "retry",
        error: "The SMTP server says its sending limit is reached.",
      };
    case "provider_error":
      return { kind: "retry", error: result.error };
    case "rejected":
      return {
        kind: "rejected",
        providerId: ORGANIZER_PROVIDER_ID,
        error: result.error,
      };
    case "uncertain":
      return {
        kind: "uncertain",
        providerId: ORGANIZER_PROVIDER_ID,
        error: result.error,
      };
  }
}

async function sendThroughOrganizer(
  config: OrganizerSmtpConfig,
  message: MailRequest,
  key: string | undefined,
): Promise<RouteOutcome> {
  let addresses: LookupAddress[];
  try {
    addresses = await lookup(config.host, { all: true });
  } catch {
    return { kind: "retry", error: "The SMTP host could not be resolved." };
  }
  // The address is resolved here, checked, and then used for the connection, so
  // the host cannot point somewhere else between the check and the send.
  const [first] = addresses;
  if (!first || addresses.some((record) => isBlockedAddress(record.address))) {
    return {
      kind: "rejected",
      providerId: ORGANIZER_PROVIDER_ID,
      error: "SMTP host must resolve to a public IPv4 address.",
    };
  }

  const sender = createSmtpSender({
    settings: {
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: { user: config.username, pass: config.password },
    },
    timeoutMs: ORGANIZER_TIMEOUT_MS,
    connectAddress: first.address,
  });
  try {
    return organizerOutcome(
      await sender.send({
        from: { email: config.fromEmail, name: config.fromName || "Tiket" },
        to: { email: message.recipientEmail, name: message.recipientName },
        subject: message.subject,
        html: message.body,
        jobKey: key,
      }),
    );
  } finally {
    sender.close();
  }
}

/**
 * Sends one email and reports what happened. The organizer's own SMTP account
 * is used when the event's organizer connected one, otherwise the platform
 * providers in `src/mail/mail.config.ts` are tried in order.
 */
export async function sendMail(
  message: MailRequest,
  eventId?: string,
  key?: string,
): Promise<DeliveryResult> {
  const organizer = eventId ? await organizerConfigFor(eventId) : null;
  if (organizer) {
    return {
      outcome: await sendThroughOrganizer(organizer, message, key),
      viaOrganizer: true,
    };
  }
  return {
    outcome: await sendViaPlatform({
      to: { email: message.recipientEmail, name: message.recipientName },
      subject: message.subject,
      html: message.body,
      jobKey: key,
    }),
    viaOrganizer: false,
  };
}

/**
 * Why a send did not go out, in words that are safe to show. Platform provider
 * errors can quote an API response, so only an organizer's own SMTP server
 * error is passed on.
 */
export function deliveryFailureMessage({
  outcome,
  viaOrganizer,
}: DeliveryResult): string {
  if (outcome.kind === "deferred") {
    return "Email delivery is at its limit for now. Please try again later.";
  }
  if (outcome.kind === "sent") return "";
  return viaOrganizer
    ? `Your SMTP server did not accept the email: ${outcome.error}`
    : "Email delivery is unavailable. Please try again later.";
}

/**
 * Sends one email for a caller that waits for the answer (sign-in codes, team
 * invitations, a test message). Anything but a successful send throws.
 */
export async function deliverMail(
  message: MailRequest,
  eventId?: string,
  key?: string,
): Promise<void> {
  const result = await sendMail(message, eventId, key);
  if (result.outcome.kind === "sent") return;
  throw new HttpError(
    result.viaOrganizer ? 502 : 503,
    deliveryFailureMessage(result),
  );
}
