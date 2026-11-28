import type { TicketPassData } from "@/types/ticket";
import { formatLocation } from "./formatLocation";

export function formatEventDate(dateString?: string | null): string {
  if (!dateString) return "";
  try {
    const d = new Date(dateString);
    if (Number.isNaN(d.getTime())) return dateString;
    return d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return dateString;
  }
}

export function resolvePassToken(
  rawKey: string,
  pass: Partial<TicketPassData>,
): string {
  const normalizedKey = rawKey.replace(/[{}]/g, "").trim().toLowerCase();

  switch (normalizedKey) {
    case "name":
    case "attendee.name":
    case "attendee_name":
      return pass.attendee?.name || "";
    case "email":
    case "attendee.email":
    case "attendee_email":
      return pass.attendee?.email || "";
    case "event_title":
    case "event.title":
    case "title":
      return pass.event?.title || "";
    case "event_date":
    case "event.date":
    case "event.startdate":
    case "date":
      return formatEventDate(pass.event?.startDate);
    case "event.enddate":
    case "event.end_date":
    case "event_end_date":
      return formatEventDate(pass.event?.endDate);
    case "event_location":
    case "event.location":
    case "event.locationdetails":
    case "location":
      return formatLocation(
        pass.event?.locationType,
        pass.event?.locationDetails,
      );
    case "ticket_type":
    case "ticket.type":
    case "tickettype":
    case "tickettype.name":
    case "type":
      return pass.ticketType?.name || "";
    case "ticket_code":
    case "ticket.code":
    case "code":
      return pass.qrCode || pass.id || "";
    case "ticket_id":
    case "ticket.id":
    case "ticketid":
    case "id":
      return pass.id || "";
    case "order_id":
    case "order.id":
    case "orderid":
      return pass.order?.id || "";
    default: {
      const cleanKey = normalizedKey
        .replace(/^responses?\./, "")
        .replace(/^form\./, "")
        .trim();
      if (!cleanKey) return "";

      const match = pass.responses?.find((r) => {
        const byName = r.name?.trim().toLowerCase();
        const byFieldId = r.fieldId?.trim().toLowerCase();
        const byLabel = r.label.trim().toLowerCase();
        return (
          (byName !== undefined &&
            byName !== "" &&
            (byName === cleanKey || byName === normalizedKey)) ||
          (byFieldId !== undefined &&
            byFieldId !== "" &&
            (byFieldId === cleanKey || byFieldId === normalizedKey)) ||
          byLabel === cleanKey ||
          byLabel === normalizedKey
        );
      });

      return match?.value ?? "";
    }
  }
}

export function interpolatePassToken(
  tokenOrText: string,
  pass: Partial<TicketPassData>,
): string {
  if (!tokenOrText) return "";
  return tokenOrText.replace(/\{\{([^}]+)\}\}/g, (_, key: string) =>
    resolvePassToken(key, pass),
  );
}
