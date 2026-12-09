import { Link } from "@tanstack/react-router";
import { ArrowRightLeft, CheckCheck, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import type { RegistrationTicket } from "@/types/registration";
import { formatDateTime } from "../../../../functions/formatSchedule";
import {
  canViewPass,
  getRefundRequestLabel,
  getTicketStatusLabel,
} from "../../../../functions/getTicketStatusLabel";
import StatusChip from "../../../StatusChip";
import RegistrationAnswers from "./components/RegistrationAnswers";
import styles from "./TicketCard.module.css";

interface TicketCardProps {
  ticket: RegistrationTicket;
  timeZone: string;
}

export default function TicketCard({ ticket, timeZone }: TicketCardProps) {
  const status = getTicketStatusLabel(ticket.status);
  return (
    <li className={styles.card} data-testid="ticket-card" data-ticket-id={ticket.id}>
      <div className={styles.head}>
        <Ticket className={styles.icon} size={18} aria-hidden="true" />
        <div className={styles.title}>
          <h3 className={styles.name}>{ticket.ticketTypeName}</h3>
          <p className={styles.meta}>
            {ticket.holderName}
            <span aria-hidden="true"> · </span>
            <span className={styles.code}>{ticket.code}</span>
          </p>
        </div>
        <StatusChip label={status.label} tone={status.tone} testId="ticket-status" />
      </div>

      {(ticket.checkedInAt ||
        ticket.pendingTransferTo ||
        ticket.refundRequest) && (
        <ul className={styles.notes}>
          {ticket.checkedInAt && (
            <li className={styles.note} data-testid="ticket-checked-in">
              <CheckCheck size={14} aria-hidden="true" />
              Checked in {formatDateTime(ticket.checkedInAt, timeZone)}
            </li>
          )}
          {ticket.pendingTransferTo && (
            <li className={styles.note} data-testid="ticket-transfer-pending">
              <ArrowRightLeft size={14} aria-hidden="true" />
              Transfer pending to {ticket.pendingTransferTo}
            </li>
          )}
          {ticket.refundRequest && (
            <li className={styles.note} data-testid="ticket-refund-request">
              {getRefundRequestLabel(ticket.refundRequest.status)}
              <span aria-hidden="true"> · </span>
              {formatMoney(ticket.refundRequest.amountPaise)}
            </li>
          )}
        </ul>
      )}

      <RegistrationAnswers answers={ticket.responses} />

      {canViewPass(ticket.status) && (
        <Button asChild variant="secondary" className={styles.passLink}>
          <Link to="/passes/$ticketId" params={{ ticketId: ticket.id }}>
            View pass
          </Link>
        </Button>
      )}
    </li>
  );
}
