import { Link } from "@tanstack/react-router";
import type { EventHost } from "@/api/events";
import styles from "./HostsCard.module.css";

interface HostsCardProps {
  eventId: string;
  hosts: EventHost[];
}

export const HOSTS_LIMIT = 5;

export default function HostsCard({ eventId, hosts }: HostsCardProps) {
  const visible = hosts.slice(0, HOSTS_LIMIT);
  const hiddenCount = hosts.length - visible.length;

  return (
    <section className={styles.card}>
      <div className={styles.header}>
        <h2 className={styles.title}>Hosts</h2>
        <Link
          to="/edit/$eventId/team"
          params={{ eventId }}
          className={styles.link}
        >
          Manage
        </Link>
      </div>

      {visible.length === 0 ? (
        <p className={styles.empty}>No hosts yet.</p>
      ) : (
        <ul className={styles.list}>
          {visible.map((host) => (
            <li key={host.id} className={styles.row}>
              <div className={styles.leftSide}>
                {host.avatarUrl && (
                  <img
                    src={host.avatarUrl}
                    className={styles.avatar}
                    alt={host.name}
                    crossOrigin="anonymous"
                  />
                )}
                <div className={styles.text}>
                  <span className={styles.name}>{host.name}</span>
                  {host.displayTitle && (
                    <span className={styles.meta}>{host.displayTitle}</span>
                  )}
                </div>
              </div>
              <span className={styles.chip}>
                {host.isCreator ? "Creator" : host.role}
              </span>
            </li>
          ))}
        </ul>
      )}

      {hiddenCount > 0 && (
        <span className={styles.more}>+{hiddenCount} more</span>
      )}
    </section>
  );
}
