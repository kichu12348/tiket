import { CheckCircle2, Clock, Info, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { Event } from "@/types/event";
import type {
  RegistrationLocation,
  RegistrationStatus,
  RegistrationTicket,
} from "@/types/registration";
import {
  getStatusCopy,
  type StatusTone,
} from "../../functions/getStatusCopy";
import buttons from "../../InfoButtons.module.css";
import CalendarMenu from "./components/CalendarMenu";
import { getPrimaryPassId } from "./functions/getPrimaryPassId";
import styles from "./RegistrationHero.module.css";

interface RegistrationHeroProps {
  event: Event;
  status: RegistrationStatus;
  tickets: RegistrationTicket[];
  location: RegistrationLocation;
  hasPaidOrder: boolean;
}

const ICONS: Record<StatusTone, LucideIcon> = {
  success: CheckCircle2,
  warning: Clock,
  danger: XCircle,
  info: Info,
};

/** Calendar entries only make sense while the registration can still be honoured. */
const CALENDAR_STATUSES: RegistrationStatus[] = [
  "confirmed",
  "pending_approval",
];

export default function RegistrationHero({
  event,
  status,
  tickets,
  location,
  hasPaidOrder,
}: RegistrationHeroProps) {
  const copy = getStatusCopy(status, hasPaidOrder);
  const Icon = ICONS[copy.tone];
  const passId = getPrimaryPassId(tickets);
  const showCalendar = CALENDAR_STATUSES.includes(status);

  return (
    <section
      className={`${styles.hero} ${styles[copy.tone]}`}
      aria-label="Registration status"
      data-testid="registration-status"
      data-status={status}
    >
      <div className={styles.head}>
        <Icon className={styles.icon} size={20} aria-hidden="true" />
        <h2 className={styles.title}>{copy.title}</h2>
      </div>
      <p className={styles.text}>{copy.text}</p>
      {(passId || showCalendar) && (
        <div className={styles.actions}>
          {passId && (
            <Link
              to="/passes/$ticketId"
              params={{ ticketId: passId }}
              className={buttons.primary}
            >
              View pass
            </Link>
          )}
          {showCalendar && <CalendarMenu event={event} location={location} />}
        </div>
      )}
    </section>
  );
}
