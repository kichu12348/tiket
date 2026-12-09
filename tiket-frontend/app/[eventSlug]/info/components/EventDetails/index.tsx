import { ArrowUpRight, Download, MapPin, Video } from "lucide-react";
import { buildGoogleCalendarUrl, buildIcsContent } from "@/lib/calendar";
import type { Event } from "@/types/event";
import type { RegistrationLocation } from "@/types/registration";
import eventStyles from "@/app/[eventSlug]/EventPage.module.css";
import { formatSchedule } from "../../functions/formatSchedule";
import { buildMapUrl } from "./functions/buildMapUrl";
import styles from "./EventDetails.module.css";

interface EventDetailsProps {
  event: Event;
  /** Null until the registration is loaded, so no venue is shown yet. */
  location: RegistrationLocation | null;
}

export default function EventDetails({ event, location }: EventDetailsProps) {
  const schedule = formatSchedule(
    event.startDate,
    event.endDate,
    event.timezone,
  );
  const details = location?.details ?? null;
  const type = location?.type ?? event.locationType;
  const isOnlineOnly = type === "online";
  const mapUrl = isOnlineOnly ? null : buildMapUrl(details);
  const joinUrl = details?.link ?? null;
  const cityLine = [details?.city, details?.state].filter(Boolean).join(", ");

  const calendarEvent = {
    title: event.title,
    startDate: event.startDate,
    endDate: event.endDate,
    description: event.description,
    locationDetails: details,
    locationType: type,
    slug: event.slug,
  };
  const googleCalUrl = buildGoogleCalendarUrl(calendarEvent);
  const icsContent = buildIcsContent(calendarEvent);

  const venueTitle = isOnlineOnly
    ? "Online event"
    : (details?.name ?? details?.address ?? "Venue shared once confirmed");
  const venueNote = isOnlineOnly
    ? joinUrl
      ? null
      : location
        ? "The link is shared once your registration is confirmed."
        : null
    : (cityLine || null);

  return (
    <section
      className={styles.details}
      aria-label="Event details"
      data-testid="event-details"
    >
      <div className={eventStyles.metaInfo}>
        <div className={eventStyles.metaItem}>
          <div className={eventStyles.calendarChip}>
            <span className={eventStyles.calendarMonth}>
              {schedule.monthShort}
            </span>
            <span className={eventStyles.calendarDay}>
              {schedule.dayNumber}
            </span>
          </div>
          <div className={eventStyles.metaText}>
            <span className={eventStyles.metaPrimary}>
              {schedule.dateLabel}
            </span>
            <span className={eventStyles.metaSecondary}>
              {schedule.timeLabel}
            </span>
          </div>
        </div>

        {location && (
          <div className={eventStyles.metaItem}>
            <div className={eventStyles.metaIcon}>
              {isOnlineOnly ? (
                <Video size={18} aria-hidden="true" />
              ) : (
                <MapPin size={18} aria-hidden="true" />
              )}
            </div>
            <div className={eventStyles.metaText}>
              <span className={eventStyles.metaPrimary}>{venueTitle}</span>
              {!isOnlineOnly && details?.address && details.name && (
                <span className={eventStyles.metaSecondary}>
                  {details.address}
                </span>
              )}
              {venueNote && (
                <span className={eventStyles.metaSecondary}>{venueNote}</span>
              )}
              <div className={styles.links}>
                {mapUrl && (
                  <a
                    href={mapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.link}
                    data-testid="map-link"
                  >
                    Open in Maps
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                )}
                {joinUrl && (
                  <a
                    href={joinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.link}
                    data-testid="join-online-link"
                  >
                    Join online
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className={styles.actions} data-testid="calendar-buttons">
        <a
          href={googleCalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.action}
          data-testid="add-to-google-calendar-btn"
        >
          Add to Google Calendar
        </a>
        <a
          suppressHydrationWarning
          href={`data:text/calendar;charset=utf-8,${encodeURIComponent(icsContent)}`}
          download={`${event.slug || "event"}.ics`}
          className={styles.action}
          data-testid="download-ics-btn"
        >
          <Download size={14} aria-hidden="true" />
          Download .ics
        </a>
      </div>
    </section>
  );
}
