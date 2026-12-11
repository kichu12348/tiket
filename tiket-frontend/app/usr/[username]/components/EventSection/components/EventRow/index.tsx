import { Link } from "@tanstack/react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import Image from "@/components/Image";
import { getImageUrl } from "@/constants/config";
import type { PublicProfileEvent } from "@/types/profile";
import { formatEventTime } from "../../../../functions/formatEventTime";
import styles from "./EventRow.module.css";

interface EventRowProps {
  event: PublicProfileEvent;
  hostName: string;
  hostAvatarUrl: string | null;
}

export default function EventRow({
  event,
  hostName,
  hostAvatarUrl,
}: EventRowProps) {
  const place =
    event.locationType === "online" ? "Virtual event" : event.locationName;

  return (
    <Link
      to="/$eventSlug"
      params={{ eventSlug: event.slug }}
      className={styles.row}
      data-testid="profile-event"
    >
      <div className={styles.thumb}>
        {event.coverImage ? (
          <Image
            src={getImageUrl(event.coverImage, { width: 240, height: 240 })}
            alt=""
            className={styles.thumbImage}
            loading="lazy"
          />
        ) : (
          <div
            className={styles.poster}
            style={
              event.themeColor ? { backgroundColor: event.themeColor } : undefined
            }
            aria-hidden="true"
          >
            {event.title.slice(0, 1).toUpperCase()}
          </div>
        )}
      </div>
      <div className={styles.text}>
        <span className={styles.time}>
          {formatEventTime(event.startDate, event.timezone)}
        </span>
        <h3 className={styles.title}>{event.title}</h3>
        <span className={styles.host}>
          <Avatar className={styles.hostAvatar}>
            {hostAvatarUrl && (
              <AvatarImage
                src={hostAvatarUrl}
                alt=""
                referrerPolicy="no-referrer"
              />
            )}
            <AvatarFallback className={styles.hostFallback}>
              {hostName.slice(0, 1).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          By {hostName}
        </span>
        {place && <span className={styles.place}>{place}</span>}
      </div>
    </Link>
  );
}
