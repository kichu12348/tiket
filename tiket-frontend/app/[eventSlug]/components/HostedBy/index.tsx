import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getImageUrl } from "@/constants/config";
import { useEventHosts } from "@/hooks/useEventHosts";
import HostSkeleton from "./components/HostSkeleton";
import { formatHostNames, MAX_VISIBLE_HOSTS } from "./functions/formatHostNames";
import { getAvatarTone } from "./functions/getAvatarTone";
import { getInitials } from "./functions/getInitials";
import styles from "./HostedBy.module.css";

interface HostedByProps {
  eventId: string;
}

export default function HostedBy({ eventId }: HostedByProps) {
  const { hosts, isLoading } = useEventHosts(eventId);
  if (!isLoading && hosts.length === 0) return null;

  const visible = hosts.slice(0, MAX_VISIBLE_HOSTS);
  const overflow = hosts.length - visible.length;

  return (
    <section
      className={styles.hostSection}
      aria-labelledby="event-hosts-heading"
      data-testid="event-hosts"
    >
      <h2 id="event-hosts-heading" className={styles.hostedByLabel}>
        Hosted By
      </h2>
      {isLoading ? (
        <HostSkeleton />
      ) : (
        <div className={styles.row}>
          <ul className={styles.stack}>
            {visible.map((host) => (
              <li
                key={host.id}
                className={styles.stackItem}
                title={host.displayTitle || host.name}
                data-testid="event-host"
              >
                <Avatar className={styles.avatar}>
                  {host.avatarUrl && (
                    <AvatarImage
                      src={getImageUrl(host.avatarUrl)}
                      alt={host.name}
                      data-testid="event-host-avatar"
                    />
                  )}
                  <AvatarFallback
                    className={`${styles.fallback} ${styles[`tone${getAvatarTone(host.id)}`]}`}
                    data-testid="event-host-initials"
                  >
                    {getInitials(host.name)}
                  </AvatarFallback>
                </Avatar>
              </li>
            ))}
            {overflow > 0 && (
              <li
                className={styles.stackItem}
                data-testid="event-hosts-overflow"
              >
                <span className={`${styles.avatar} ${styles.overflow}`}>
                  +{overflow}
                </span>
              </li>
            )}
          </ul>
          <p className={styles.names}>
            {formatHostNames(hosts.map((host) => host.name))}
          </p>
        </div>
      )}
    </section>
  );
}