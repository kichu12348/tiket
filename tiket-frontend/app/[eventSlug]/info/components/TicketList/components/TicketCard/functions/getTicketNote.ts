import { formatMoney } from "@/lib/money";
import type { RegistrationTicket } from "@/types/registration";
import { formatDateTime } from "../../../../../functions/formatSchedule";
import { getRefundRequestLabel } from "../../../../../functions/getTicketStatusLabel";

export interface TicketNote {
  testId: string;
  text: string;
}

/** The single most useful line under a ticket: check-in, then transfer, then refund. */
export function getTicketNote(
  ticket: RegistrationTicket,
  timeZone: string,
): TicketNote | null {
  if (ticket.checkedInAt) {
    return {
      testId: "ticket-checked-in",
      text: `Checked in ${formatDateTime(ticket.checkedInAt, timeZone)}`,
    };
  }
  if (ticket.pendingTransferTo) {
    return {
      testId: "ticket-transfer-pending",
      text: `Transfer pending to ${ticket.pendingTransferTo}`,
    };
  }
  if (ticket.refundRequest) {
    return {
      testId: "ticket-refund-request",
      text: `${getRefundRequestLabel(ticket.refundRequest.status)} · ${formatMoney(ticket.refundRequest.amountPaise)}`,
    };
  }
  return null;
}
