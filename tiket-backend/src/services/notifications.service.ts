import db from "@db";
import {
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
import { and, eq, inArray } from "drizzle-orm";
import type { Transaction } from "../db/types";
import { deliverMail } from "./mail.service";
import { sanitizeEmailHtml } from "../utils/html";
import { v7 as uuidv7 } from "uuid";
import {
  DEFAULT_TEMPLATES,
  interpolateTemplate,
  compileEmailJsonToHtml,
  type InterpolationData,
} from "../utils/emailService";
import type { EmailDocumentJSON } from "@db/schema";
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

  let subject: string;
  let body: string;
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
    const template = activeTemplate || defaultConfirmation;
    templateId = activeTemplate?.id;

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

    const rawSubject =
      template?.subject || `Registration confirmation: ${data.event.title}`;
    let renderedBody = "";
    if (
      template?.body &&
      typeof template.body === "object" &&
      "doc" in (template.body as object)
    ) {
      renderedBody = compileEmailJsonToHtml(
        template.body as EmailDocumentJSON,
        interpolationData,
      );
    } else {
      renderedBody = interpolateTemplate(
        String(template?.body || "<p>Your registration is confirmed.</p>"),
        interpolationData,
      );
    }

    subject = interpolateTemplate(rawSubject, interpolationData);
    body = sanitizeEmailHtml(renderedBody);
  } else {
    const status =
      kind === "pending"
        ? "Your registration is awaiting organizer approval. This is not an entry pass."
        : "Your registration was declined. Any captured payment is being refunded.";
    subject = `Registration ${kind}: ${data.event.title}`;
    body = sanitizeEmailHtml(
      `<h2>${status}</h2><p>${data.event.title}</p><p><a href="${infoUrl}">View registration</a></p>`,
    );
  }

  await tx
    .insert(deliveryJobs)
    .values({
      key: `order:${orderId}:${kind}`,
      eventId: data.event.id,
      payload: {
        recipientEmail: data.user.email,
        recipientName: data.user.name,
        subject,
        body,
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
  let renderedBody = "";
  if (
    activeTemplate.body &&
    typeof activeTemplate.body === "object" &&
    "doc" in (activeTemplate.body as object)
  ) {
    renderedBody = compileEmailJsonToHtml(
      activeTemplate.body as EmailDocumentJSON,
      interpolationData,
    );
  } else {
    renderedBody = interpolateTemplate(
      String(
        activeTemplate.body || "<p>Welcome! You have been checked in.</p>",
      ),
      interpolationData,
    );
  }

  const subject = interpolateTemplate(rawSubject, interpolationData);
  const body = sanitizeEmailHtml(renderedBody);

  await tx
    .insert(deliveryJobs)
    .values({
      key: `checkin:${ticketId}`,
      eventId: data.event.id,
      payload: {
        recipientEmail: data.user.email,
        recipientName: data.user.name,
        subject,
        body,
        templateId: activeTemplate.id,
        templateType: activeTemplate.type || "checkin",
      },
    })
    .onConflictDoNothing();
}

export const DELIVERY_BATCH_SIZE = 50;

export async function processDeliveries(): Promise<JobResult> {
  const pending = await db
    .select()
    .from(deliveryJobs)
    .where(eq(deliveryJobs.status, "queued"))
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
      const logId = uuidv7();
      const renderedBody = sanitizeEmailHtml(job.payload.body);
      const trackingPixel = `<img src="${process.env.CDN_URL || "http://localhost:3001"}/api/emails/track/${logId}.gif" width="1" height="1" alt="" style="display:none;width:1px;height:1px;" />`;
      const bodyWithPixel = `${renderedBody}${trackingPixel}`;

      let templateType = job.payload.templateType;
      if (!templateType && job.payload.templateId) {
        try {
          const [tpl] = await db
            .select({ type: emailTemplates.type })
            .from(emailTemplates)
            .where(eq(emailTemplates.id, job.payload.templateId));
          if (tpl) templateType = tpl.type;
        } catch {
          // fallback
        }
      }
      templateType = templateType || "custom";

      await deliverMail(
        {
          ...job.payload,
          body: bodyWithPixel,
        },
        job.eventId,
        job.key,
      );
      await db.transaction(async (tx) => {
        await tx
          .update(deliveryJobs)
          .set({ status: "sent", updatedAt: new Date() })
          .where(eq(deliveryJobs.key, job.key));
        await tx.insert(emailLogs).values({
          id: logId,
          eventId: job.eventId,
          templateId: job.payload.templateId || null,
          templateType,
          recipientEmail: job.payload.recipientEmail,
          recipientName: job.payload.recipientName || null,
          subject: job.payload.subject,
          renderedBody,
          status: "sent",
          errorMessage: null,
        });
      });
    } catch (error) {
      // Delivery may have succeeded before a timeout. Do not automatically duplicate SMTP messages.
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
