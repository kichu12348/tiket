import { useState } from "react";
import type { PublicProfileEvent } from "@/types/profile";
import EventRow from "./components/EventRow";
import styles from "./EventSection.module.css";

interface EventSectionProps {
  title: string;
  events: PublicProfileEvent[];
  hostName: string;
  hostAvatarUrl: string | null;
  /** Shown instead of the list when there are no events. */
  emptyText?: string;
  /** Show this many at first, with a "View all" link for the rest. */
  initialCount?: number;
  testId: string;
}

export default function EventSection({
  title,
  events,
  hostName,
  hostAvatarUrl,
  emptyText,
  initialCount,
  testId,
}: EventSectionProps) {
  const [expanded, setExpanded] = useState(false);
  const collapsible = initialCount !== undefined && events.length > initialCount;
  const shown =
    collapsible && !expanded ? events.slice(0, initialCount) : events;

  return (
    <section className={styles.section} aria-label={title} data-testid={testId}>
      <div className={styles.header}>
        <h2 className={styles.title}>{title}</h2>
        {collapsible && !expanded && (
          <button
            type="button"
            className={styles.viewAll}
            onClick={() => setExpanded(true)}
            data-testid={`${testId}-view-all`}
          >
            View all
          </button>
        )}
      </div>
      {events.length === 0 ? (
        <p className={styles.empty}>{emptyText}</p>
      ) : (
        <div className={styles.list}>
          {shown.map((event) => (
            <EventRow
              key={event.slug}
              event={event}
              hostName={hostName}
              hostAvatarUrl={hostAvatarUrl}
            />
          ))}
        </div>
      )}
    </section>
  );
}
