import { MapPin, Ticket } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { TicketPassData, UserTicketSummary } from "@/types/ticket";
import { getImageUrl } from "@/constants/config";
import Image from "@/components/Image";
import eventStyles from "../EventCard/EventCard.module.css";
import styles from "./TicketCard.module.css";
import {
  getTicketLocationText,
  getTicketStatusLabel,
  getTicketStatusTone,
} from "./functions/ticketDisplay";

const timeFormatter = new Intl.DateTimeFormat("en", {
  hour: "numeric",
  minute: "2-digit",
});

const toneClass = {
  success: styles.toneSuccess,
  warning: styles.toneWarning,
  muted: styles.toneMuted,
  danger: styles.toneDanger,
} as const;

type TicketCardProps = {
  ticket: TicketPassData | UserTicketSummary;
};

export default function TicketCard({ ticket }: TicketCardProps) {
  const { event, ticketType } = ticket;
  const status = ticket.status || "active";
  const start = new Date(event.startDate);
  const end = new Date(event.endDate || event.startDate);
  const now = new Date();
  const isLive = now >= start && now <= end;
  const tone = getTicketStatusTone(status);

  return (
    <Link
      to="/$eventSlug/info"
      params={{ eventSlug: event.slug }}
      className={eventStyles.card}
      data-testid={`ticket-card-${ticket.id}`}
    >
      <div className={eventStyles.infoColumn}>
        <div className={eventStyles.kicker}>
          {isLive && (
            <span className={eventStyles.statusLive}>
              <span className={eventStyles.liveDot} /> LIVE
            </span>
          )}
          <span className={eventStyles.time}>{timeFormatter.format(start)}</span>
          <span
            className={`${styles.statusBadge} ${toneClass[tone]}`}
            data-status={status}
            data-testid={`ticket-status-${status}`}
          >
            {getTicketStatusLabel(status)}
          </span>
        </div>

        <h3 className={eventStyles.title}>{event.title}</h3>

        <div className={eventStyles.meta}>
          <div className={eventStyles.metaRow}>
            <Ticket size={14} className={eventStyles.metaIcon} />
            <span className={eventStyles.metaText}>
              {ticketType?.name || "General Admission"}
            </span>
          </div>

          <div className={eventStyles.metaRow}>
            <MapPin size={14} className={eventStyles.metaIcon} />
            <span className={eventStyles.metaText}>
              {getTicketLocationText(event)}
            </span>
          </div>
        </div>
      </div>

      <div className={eventStyles.imageColumn}>
        {event.coverImage ? (
          <Image
            src={getImageUrl(event.coverImage, { width: 400, height: 400 })}
            alt={event.title}
            className={eventStyles.imageFallback}
            loading="lazy"
          />
        ) : (
          <div className={eventStyles.generatedPoster} aria-hidden="true">
            <span className={eventStyles.posterTitle}>{event.title}</span>
          </div>
        )}
      </div>
    </Link>
  );
}
