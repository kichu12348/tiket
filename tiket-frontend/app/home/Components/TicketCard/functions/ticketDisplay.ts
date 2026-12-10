import type { TicketPassEvent, TicketStatus } from "@/types/ticket";

export function getTicketStatusLabel(status: TicketStatus): string {
  switch (status) {
    case "active":
      return "Active";
    case "pending":
      return "Pending";
    case "pending_approval":
      return "Pending Approval";
    case "used":
      return "Used";
    case "transferred":
      return "Transferred";
    case "cancelled":
      return "Cancelled";
    case "refunded":
      return "Refunded";
    default:
      return status;
  }
}

export type TicketStatusTone = "success" | "warning" | "muted" | "danger";

export function getTicketStatusTone(status: TicketStatus): TicketStatusTone {
  switch (status) {
    case "pending":
    case "pending_approval":
      return "warning";
    case "used":
    case "transferred":
      return "muted";
    case "cancelled":
    case "refunded":
      return "danger";
    default:
      return "success";
  }
}

export function getTicketLocationText(event: TicketPassEvent): string {
  if (event.locationType === "online") return "Virtual Event";
  const details = event.locationDetails;
  if (typeof details === "string") return details || "Venue TBA";
  return details?.name || "Venue TBA";
}
