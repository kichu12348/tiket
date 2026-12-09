import type { RegistrationTicket } from "@/types/registration";
import TicketCard from "./components/TicketCard";
import styles from "./TicketList.module.css";

interface TicketListProps {
  tickets: RegistrationTicket[];
  timeZone: string;
}

export default function TicketList({ tickets, timeZone }: TicketListProps) {
  if (tickets.length === 0) return null;
  return (
    <section
      className={styles.section}
      aria-labelledby="info-tickets-heading"
      data-testid="info-tickets"
    >
      <h2 id="info-tickets-heading" className={styles.heading}>
        {tickets.length === 1 ? "Your ticket" : "Your tickets"}
      </h2>
      <ul className={styles.list}>
        {tickets.map((ticket) => (
          <TicketCard key={ticket.id} ticket={ticket} timeZone={timeZone} />
        ))}
      </ul>
    </section>
  );
}
