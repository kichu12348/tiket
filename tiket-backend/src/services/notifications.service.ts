import db from "@db";
import {
  DELIVERY_PRIORITY,
  deliveryJobs,
  emailLogs,
  emailTemplates,
  events,
  orders,
  tickets,
  ticketTypes,
  forms,
  formResponses,
  users,
} from "@db/schema";
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { compileHtmlBody, renderCompiled } from "@tiket/email-compiler";
import type { Transaction } from "../db/types";
import { deliveryFailureMessage, sendMail } from "./mail.service";
import {
  compileTemplateBody,
  ensureTemplateBody,
  getBody,
  pickVariables,
  storeCompiledBody,
  type StoredBody,
} from "./email-body.service";
import { v7 as uuidv7 } from "uuid";
import {
  DEFAULT_TEMPLATES,
  interpolateTemplate,
  type InterpolationData,
} from "../utils/emailService";
import { formatResponseValue } from "../utils/response-values";
import type { JobResult } from "./drain.service";

export async function enqueueOrderEmail(
  tx: Transaction,
  orderId: string,
  kind: "pending" | "confirmation" | "declined",
) {
  const [data] = await tx
    .select({ event: events, user: users })
    .from(orders)
    .innerJoin(events, eq(events.id, orders.eventId))
    .innerJoin(users, eq(users.id, orders.userId))
    .where(eq(orders.id, orderId));
  if (!data) return;

  const orderTickets = await tx
    .select({
      id: tickets.id,
      qrCode: tickets.qrCode,
      ticketTypeName: ticketTypes.name,
    })
    .from(tickets)
    .innerJoin(ticketTypes, eq(tickets.ticketTypeId, ticketTypes.id))
    .where(eq(tickets.orderId, orderId));

  const [formRow] = await tx
    .select({ fields: forms.fields })
    .from(forms)
    .where(
      and(eq(forms.eventId, data.event.id), eq(forms.type, "registration")),
    );

  const ticketIds = orderTickets.map((t) => t.id);
  const responseRows =
    ticketIds.length > 0
      ? await tx
          .select({
            ticketId: formResponses.ticketId,
            responses: formResponses.responses,
          })
          .from(formResponses)
          .where(
            and(
              inArray(formResponses.ticketId, ticketIds),
              eq(formResponses.type, "registration"),
            ),
          )
      : [];

  const [organizer] = await tx
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, data.event.organizationId));

  const formFieldsMap = new Map(
    (formRow?.fields || []).map((f) => [f.id, f.label]),
  );
  const formMap: Record<string, string> = {};
  for (const row of responseRows) {
    for (const resp of row.responses || []) {
      if (resp.responseValue !== null && resp.responseValue !== undefined) {
        formMap[resp.fieldId] = formatResponseValue(resp.responseValue);
        const label = formFieldsMap.get(resp.fieldId);
        if (label) {
          formMap[label] = formatResponseValue(resp.responseValue);
        }
      }
    }
  }

  const origin = (process.env.FRONTEND_URL || "http://localhost:3000").split(
    ",",
  )[0]!;
  const primaryTicket = orderTickets[0];
  const passUrl = primaryTicket ? `${origin}/passes/${primaryTicket.id}` : "";
  const infoUrl = `${origin}/${data.event.slug}/info`;
  const qrCode = primaryTicket?.qrCode || "";
  const qrCodeUrl = qrCode
    ? `https://quickchart.io/qr?text=${encodeURIComponent(qrCode)}&size=300&margin=1`
    : "";

  let locationStr = "Venue";
  if (data.event.locationType === "online") {
    locationStr = "Online Stream";
  } else if (
    data.event.locationDetails &&
    typeof data.event.locationDetails === "object" &&
    "address" in data.event.locationDetails &&
    typeof data.event.locationDetails.address === "string"
  ) {
    locationStr = data.event.locationDetails.address;
  }

  const interpolationData: InterpolationData = {
    event: {
      title: data.event.title,
      startDate: data.event.startDate
        ? new Date(data.event.startDate).toLocaleString()
        : "",
      endDate: data.event.endDate
        ? new Date(data.event.endDate).toLocaleString()
        : "",
      location: locationStr,
      url: `${origin}/${data.event.slug}`,
      passUrl,
      infoUrl,
      organizerName: organizer?.name || "Organizer",
    },
    attendee: {
      name: data.user.name,
      email: data.user.email,
      type: primaryTicket?.ticketTypeName || "Attendee",
    },
    ticket: {
      id: primaryTicket?.id,
      type: primaryTicket?.ticketTypeName || "Pass",
      qrCode,
      qrCodeUrl,
    },
    form: formMap,
  };

  let subject: string;
  let stored: StoredBody;
  let templateId: string | undefined = undefined;

  if (kind === "confirmation") {
    const [activeTemplate] = await tx
      .select()
      .from(emailTemplates)
      .where(
        and(
          eq(emailTemplates.eventId, data.event.id),
          eq(emailTemplates.type, "confirmation"),
          eq(emailTemplates.isActive, true),
        ),
      );

    const defaultConfirmation = DEFAULT_TEMPLATES.find(
      (t) => t.type === "confirmation",
    );
    const fallbackHtml = "<p>Your registration is confirmed.</p>";
    templateId = activeTemplate?.id;
    stored = activeTemplate
      ? await ensureTemplateBody(tx, activeTemplate, fallbackHtml)
      : await storeCompiledBody(
          tx,
          compileTemplateBody(defaultConfirmation?.body, fallbackHtml),
        );

    const rawSubject =
      activeTemplate?.subject ||
      defaultConfirmation?.subject ||
      `Registration confirmation: ${data.event.title}`;
    subject = interpolateTemplate(rawSubject, interpolationData);
  } else {
    const status =
      kind === "pending"
        ? "Your registration is awaiting organizer approval. This is not an entry pass."
        : "Your registration was declined. Any captured payment is being refunded.";
    subject = `Registration ${kind}: ${data.event.title}`;
    stored = await storeCompiledBody(
      tx,
      compileHtmlBody(
        `<h2>${status}</h2><p>{{event.title}}</p><p><a href="{{event.infoUrl}}">View registration</a></p>`,
      ),
    );
  }

  await tx
    .insert(deliveryJobs)
    .values({
      key: `order:${orderId}:${kind}`,
      eventId: data.event.id,
      priority: DELIVERY_PRIORITY.transactional,
      payload: {
        recipientEmail: data.user.email,
        recipientName: data.user.name,
        subject,
        bodyId: stored.id,
        vars: pickVariables(stored.content.variables, interpolationData),
        templateId,
        templateType: kind === "confirmation" ? "confirmation" : "custom",
      },
    })
    .onConflictDoNothing();
}

export async function enqueueCheckInEmail(
  tx: Transaction,
  eventId: string,
  ticketId: string,
) {
  const [activeTemplate] = await tx
    .select()
    .from(emailTemplates)
    .where(
      and(
        eq(emailTemplates.eventId, eventId),
        eq(emailTemplates.type, "checkin"),
        eq(emailTemplates.isActive, true),
      ),
    );

  if (!activeTemplate) return;

  const [data] = await tx
    .select({
      event: events,
      ticket: tickets,
      user: users,
      ticketType: ticketTypes,
    })
    .from(tickets)
    .innerJoin(events, eq(events.id, tickets.eventId))
    .innerJoin(users, eq(users.id, tickets.userId))
    .innerJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
    .where(eq(tickets.id, ticketId));

  if (!data) return;

  const [formRow] = await tx
    .select({ fields: forms.fields })
    .from(forms)
    .where(
      and(eq(forms.eventId, data.event.id), eq(forms.type, "registration")),
    );

  const [responseRow] = await tx
    .select({ responses: formResponses.responses })
    .from(formResponses)
    .where(
      and(
        eq(formResponses.ticketId, ticketId),
        eq(formResponses.type, "registration"),
      ),
    );

  const [organizer] = await tx
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, data.event.organizationId));

  const formFieldsMap = new Map(
    (formRow?.fields || []).map((f) => [f.id, f.label]),
  );
  const formMap: Record<string, string> = {};
  for (const resp of responseRow?.responses || []) {
    if (resp.responseValue !== null && resp.responseValue !== undefined) {
      formMap[resp.fieldId] = formatResponseValue(resp.responseValue);
      const label = formFieldsMap.get(resp.fieldId);
      if (label) {
        formMap[label] = formatResponseValue(resp.responseValue);
      }
    }
  }

  const origin = (process.env.FRONTEND_URL || "http://localhost:3000").split(
    ",",
  )[0]!;
  const passUrl = `${origin}/passes/${ticketId}`;
  const infoUrl = `${origin}/${data.event.slug}/info`;
  const qrCode = data.ticket.qrCode || "";
  const qrCodeUrl = qrCode
    ? `https://quickchart.io/qr?text=${encodeURIComponent(qrCode)}&size=300&margin=1`
    : "";

  let locationStr = "Venue";
  if (data.event.locationType === "online") {
    locationStr = "Online Stream";
  } else if (
    data.event.locationDetails &&
    typeof data.event.locationDetails === "object" &&
    "address" in data.event.locationDetails &&
    typeof data.event.locationDetails.address === "string"
  ) {
    locationStr = data.event.locationDetails.address;
  }

  const interpolationData: InterpolationData = {
    event: {
      title: data.event.title,
      startDate: data.event.startDate
        ? new Date(data.event.startDate).toLocaleString()
        : "",
      endDate: data.event.endDate
        ? new Date(data.event.endDate).toLocaleString()
        : "",
      location: locationStr,
      url: `${origin}/${data.event.slug}`,
      passUrl,
      infoUrl,
      organizerName: organizer?.name || "Organizer",
    },
    attendee: {
      name: data.user.name,
      email: data.user.email,
      type: data.ticketType.name || "Attendee",
    },
    ticket: {
      id: data.ticket.id,
      type: data.ticketType.name || "Pass",
      qrCode,
      qrCodeUrl,
    },
    form: formMap,
  };

  const rawSubject =
    activeTemplate.subject || `Welcome to ${data.event.title}!`;
  const stored = await ensureTemplateBody(
    tx,
    activeTemplate,
    "<p>Welcome! You have been checked in.</p>",
  );
  const subject = interpolateTemplate(rawSubject, interpolationData);

  await tx
    .insert(deliveryJobs)
    .values({
      key: `checkin:${ticketId}`,
      eventId: data.event.id,
      priority: DELIVERY_PRIORITY.transactional,
      payload: {
        recipientEmail: data.user.email,
        recipientName: data.user.name,
        subject,
        bodyId: stored.id,
        vars: pickVariables(stored.content.variables, interpolationData),
        templateId: activeTemplate.id,
        templateType: activeTemplate.type || "checkin",
      },
    })
    .onConflictDoNothing();
}

export const DELIVERY_BATCH_SIZE = 50;
/** After this many failed tries the job is marked failed. */
export const MAX_DELIVERY_ATTEMPTS = 5;
/** How long a job waits after every provider failed before it is tried again. */
export const DELIVERY_RETRY_DELAY_MS = 15 * 60_000;

type DeliveryJob = typeof deliveryJobs.$inferSelect;

function trackingPixel(logId: string): string {
  return `<img src="${process.env.CDN_URL || "http://localhost:3001"}/api/emails/track/${logId}.gif" width="1" height="1" alt="" style="display:none;width:1px;height:1px;" />`;
}

async function resolveTemplateType(job: DeliveryJob): Promise<string> {
  if (job.payload.templateType) return job.payload.templateType;
  if (job.payload.templateId) {
    try {
      const [template] = await db
        .select({ type: emailTemplates.type })
        .from(emailTemplates)
        .where(eq(emailTemplates.id, job.payload.templateId));
      if (template) return template.type;
    } catch {
      // fall back to custom
    }
  }
  return "custom";
}

/** Marks a job failed and records it in the log the organizer sees. */
async function failJob(
  job: DeliveryJob,
  logId: string,
  templateType: string,
  jobError: string,
  logMessage: string,
  bodyId: string | null = job.payload.bodyId,
) {
  await db.transaction(async (tx) => {
    await tx
      .update(deliveryJobs)
      .set({ status: "failed", error: jobError, updatedAt: new Date() })
      .where(eq(deliveryJobs.key, job.key));
    await tx.insert(emailLogs).values({
      id: logId,
      eventId: job.eventId,
      templateId: job.payload.templateId || null,
      templateType,
      recipientEmail: job.payload.recipientEmail,
      recipientName: job.payload.recipientName || null,
      subject: job.payload.subject,
      bodyId,
      vars: job.payload.vars,
      status: "failed",
      errorMessage: logMessage,
    });
  });
}

/** Sends one claimed job and records what happened to it. */
async function deliverJob(job: DeliveryJob) {
  const body = await getBody(db, job.payload.bodyId);
  const logId = uuidv7();
  const templateType = await resolveTemplateType(job);

  if (!body) {
    await failJob(
      job,
      logId,
      templateType,
      "The email body is missing.",
      "The email body is missing.",
      null,
    );
    return;
  }

  const html = renderCompiled(body, job.payload.vars);
  const result = await sendMail(
    {
      recipientEmail: job.payload.recipientEmail,
      recipientName: job.payload.recipientName,
      subject: job.payload.subject,
      body: `${html}${trackingPixel(logId)}`,
    },
    job.eventId,
    job.key,
  );
  const { outcome } = result;

  switch (outcome.kind) {
    case "sent":
      await db.transaction(async (tx) => {
        await tx
          .update(deliveryJobs)
          .set({
            status: "sent",
            providerId: outcome.providerId,
            error: null,
            updatedAt: new Date(),
          })
          .where(eq(deliveryJobs.key, job.key));
        await tx.insert(emailLogs).values({
          id: logId,
          eventId: job.eventId,
          templateId: job.payload.templateId || null,
          templateType,
          recipientEmail: job.payload.recipientEmail,
          recipientName: job.payload.recipientName || null,
          subject: job.payload.subject,
          bodyId: job.payload.bodyId,
          vars: job.payload.vars,
          providerId: outcome.providerId,
          status: "sent",
          errorMessage: null,
        });
      });
      return;

    case "deferred":
      // Every provider is full. The cron sweep picks the job up once a window resets.
      await db
        .update(deliveryJobs)
        .set({
          status: "queued",
          runAfter: outcome.runAfter,
          error: null,
          updatedAt: new Date(),
        })
        .where(eq(deliveryJobs.key, job.key));
      return;

    case "retry": {
      const attempts = job.attempts + 1;
      if (attempts >= MAX_DELIVERY_ATTEMPTS) {
        await failJob(
          job,
          logId,
          templateType,
          outcome.error,
          deliveryFailureMessage(result),
        );
        return;
      }
      await db
        .update(deliveryJobs)
        .set({
          status: "queued",
          attempts,
          runAfter: new Date(Date.now() + DELIVERY_RETRY_DELAY_MS),
          error: outcome.error,
          updatedAt: new Date(),
        })
        .where(eq(deliveryJobs.key, job.key));
      return;
    }

    case "rejected":
      await failJob(
        job,
        logId,
        templateType,
        outcome.error,
        deliveryFailureMessage(result),
      );
      return;

    case "uncertain":
      // The message may have gone out. Never send it a second time automatically.
      await db
        .update(deliveryJobs)
        .set({
          status: "uncertain",
          providerId: outcome.providerId,
          error: outcome.error,
          updatedAt: new Date(),
        })
        .where(eq(deliveryJobs.key, job.key));
      return;
  }
}

export async function processDeliveries(): Promise<JobResult> {
  const pending = await db
    .select()
    .from(deliveryJobs)
    .where(
      and(
        eq(deliveryJobs.status, "queued"),
        // The database clock, like the column default. The app server and the database may disagree by a few seconds.
        lte(deliveryJobs.runAfter, sql`now()`),
      ),
    )
    .orderBy(asc(deliveryJobs.priority), asc(deliveryJobs.runAfter))
    .limit(DELIVERY_BATCH_SIZE);
  for (const job of pending) {
    const [claim] = await db
      .update(deliveryJobs)
      .set({ status: "processing", updatedAt: new Date() })
      .where(
        and(eq(deliveryJobs.key, job.key), eq(deliveryJobs.status, "queued")),
      )
      .returning();
    if (!claim) continue;
    try {
      await deliverJob(claim);
    } catch (error) {
      // Delivery may have succeeded before the failure. Do not automatically duplicate messages.
      await db
        .update(deliveryJobs)
        .set({
          status: "uncertain",
          error:
            error instanceof Error
              ? error.message
              : "Delivery requires review.",
          updatedAt: new Date(),
        })
        .where(eq(deliveryJobs.key, job.key));
    }
  }
  return { processed: pending.length, failed: 0 };
}
