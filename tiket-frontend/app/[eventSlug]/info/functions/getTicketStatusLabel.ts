import type {
  RegistrationRefundRequestStatus,
  RegistrationTicketStatus,
} from "@/types/registration";
import type { StatusTone } from "./getStatusCopy";

export interface TicketStatusLabel {
  label: string;
  tone: StatusTone | "neutral";
}

const TICKET_LABELS: Record<RegistrationTicketStatus, TicketStatusLabel> = {
  pending: { label: "Pending", tone: "neutral" },
  pending_approval: { label: "Pending approval", tone: "warning" },
  active: { label: "Active", tone: "success" },
  used: { label: "Checked in", tone: "info" },
  refunded: { label: "Refunded", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "danger" },
  transferred: { label: "Transferred", tone: "neutral" },
};

const REFUND_REQUEST_LABELS: Record<
  RegistrationRefundRequestStatus,
  string
> = {
  pending: "Refund requested",
  approved: "Refund approved",
  rejected: "Refund declined",
  processed: "Refunded",
};

export function getTicketStatusLabel(
  status: RegistrationTicketStatus,
): TicketStatusLabel {
  return TICKET_LABELS[status];
}

export function getRefundRequestLabel(
  status: RegistrationRefundRequestStatus,
): string {
  return REFUND_REQUEST_LABELS[status];
}

/** The pass page only works for tickets that can still get you in. */
export function canViewPass(status: RegistrationTicketStatus): boolean {
  return status === "active" || status === "used";
}
