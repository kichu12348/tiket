import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import type { RecentActivityItem } from "@/types/attendee";
import styles from "./RecentRegistrations.module.css";

interface RecentRegistrationsProps {
  eventId: string;
  items: RecentActivityItem[];
  isLoading: boolean;
}

export const RECENT_REGISTRATIONS_LIMIT = 5;

function timeAgo(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return formatDistanceToNow(date, { addSuffix: true });
}

function statusLabel(status: string): string {
  if (status === "used") return "Checked In";
  return status.charAt(0).toUpperCase() + status.slice(1).replace("_", " ");
}

export default function RecentRegistrations({
  eventId,
  items,
  isLoading,
}: RecentRegistrationsProps) {
  const visible = items.slice(0, RECENT_REGISTRATIONS_LIMIT);

  return (
    <section className={styles.card}>
      <div className={styles.header}>
        <h2 className={styles.title}>Recent Registrations</h2>
        <Link
          to="/edit/$eventId/attendees"
          params={{ eventId }}
          className={styles.link}
        >
          View all
        </Link>
      </div>

      {isLoading ? (
        <p className={styles.empty}>Loading...</p>
      ) : visible.length === 0 ? (
        <p className={styles.empty}>No registrations yet.</p>
      ) : (
        <ul className={styles.list}>
          {visible.map((item) => (
            <li key={item.id} className={styles.row}>
              <div className={styles.text}>
                <span className={styles.name}>
                  {item.attendeeName || "Attendee"}
                </span>
                <span className={styles.meta}>
                  {[item.ticketTypeName, timeAgo(item.timestamp)]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              <span
                className={styles.chip}
                data-tone={item.status === "used" ? "success" : "neutral"}
              >
                {statusLabel(item.status)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
