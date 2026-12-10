import { ArrowUpRight, MapPin, Video } from "lucide-react";
import type { RegistrationLocation } from "@/types/registration";
import buttons from "../../InfoButtons.module.css";
import { buildMapUrl } from "./functions/buildMapUrl";
import styles from "./LocationCard.module.css";

interface LocationCardProps {
  location: RegistrationLocation;
}

export default function LocationCard({ location }: LocationCardProps) {
  const details = location.details;
  const isOnlineOnly = location.type === "online";
  const mapUrl = isOnlineOnly ? null : buildMapUrl(details);
  const joinUrl = details?.link ?? null;
  const cityLine = [details?.city, details?.state].filter(Boolean).join(", ");

  const title = isOnlineOnly
    ? "Online event"
    : (details?.name ?? details?.address ?? "Venue shared once confirmed");
  const lines: string[] = isOnlineOnly
    ? joinUrl
      ? []
      : ["The link is shared once your registration is confirmed."]
    : [
        details?.name && details.address ? details.address : null,
        cityLine || null,
      ].filter((line): line is string => Boolean(line));

  return (
    <section
      className={styles.section}
      aria-labelledby="info-location-heading"
      data-testid="event-details"
    >
      <h2 id="info-location-heading" className={styles.heading}>
        Location
      </h2>
      <div className={styles.card}>
        <div className={styles.icon}>
          {isOnlineOnly ? (
            <Video size={18} aria-hidden="true" />
          ) : (
            <MapPin size={18} aria-hidden="true" />
          )}
        </div>
        <div className={styles.text}>
          <span className={styles.title}>{title}</span>
          {lines.map((line) => (
            <span key={line} className={styles.line}>
              {line}
            </span>
          ))}
        </div>
        {mapUrl && (
          <a
            href={mapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={buttons.link}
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
            className={buttons.link}
            data-testid="join-online-link"
          >
            Join online
            <ArrowUpRight size={14} aria-hidden="true" />
          </a>
        )}
      </div>
    </section>
  );
}
