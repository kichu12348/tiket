import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { RegistrationTicket } from "@/types/registration";
import {
  canViewPass,
  getTicketStatusLabel,
} from "../../../../functions/getTicketStatusLabel";
import StatusChip from "../../../StatusChip";
import { getTicketNote } from "./functions/getTicketNote";
import styles from "./TicketCard.module.css";

interface TicketCardProps {
  ticket: RegistrationTicket;
  timeZone: string;
}

export default function TicketCard({ ticket, timeZone }: TicketCardProps) {
  const status = getTicketStatusLabel(ticket.status);
  const viewable = canViewPass(ticket.status);
  const note = getTicketNote(ticket, timeZone);

  const content = (
    <>
      <div className={styles.text}>
        <h3 className={styles.name}>{ticket.ticketTypeName}</h3>
        <p className={styles.meta}>
          {ticket.holderName}
          <span aria-hidden="true"> · </span>
          <span className={styles.code}>{ticket.code}</span>
        </p>
        {note && (
          <p className={styles.note} data-testid={note.testId}>
            {note.text}
          </p>
        )}
      </div>
      {/* <StatusChip
        label={status.label}
        tone={status.tone}
        testId="ticket-status"
      /> */}
      {viewable && (
        <ChevronRight className={styles.chevron} size={18} aria-hidden="true" />
      )}
    </>
  );

  return (
    <li
      className={styles.item}
      data-testid="ticket-card"
      data-ticket-id={ticket.id}
    >
      {viewable ? (
        <Link
          to="/passes/$ticketId"
          params={{ ticketId: ticket.id }}
          className={`${styles.row} ${styles.rowLink}`}
          aria-label={`View pass: ${ticket.ticketTypeName}`}
        >
          {content}
        </Link>
      ) : (
        <div className={styles.row}>{content}</div>
      )}
    </li>
  );
}
