import type {
  EventInsightsSummary,
  TierBreakdownItem,
} from "@/types/attendee";
import { buildTierSegments } from "../../functions/tiers";
import styles from "./AtAGlance.module.css";

interface AtAGlanceProps {
  summary: EventInsightsSummary;
  tierBreakdown: TierBreakdownItem[];
}

export default function AtAGlance({ summary, tierBreakdown }: AtAGlanceProps) {
  const capacity =
    summary.capacity !== null && summary.capacity > 0 ? summary.capacity : null;
  const segments = buildTierSegments(tierBreakdown, capacity);
  const filledPercent =
    capacity !== null
      ? Math.min(100, Math.round((summary.confirmedCount / capacity) * 100))
      : null;

  return (
    <section className={styles.card} aria-label="At a glance">
      <div className={styles.top}>
        <div className={styles.guests}>
          <span className={styles.label}>Guests</span>
          <div className={styles.valueRow}>
            <span className={styles.value}>{summary.confirmedCount}</span>
            {capacity !== null && (
              <span className={styles.capacity}>/ {capacity}</span>
            )}
          </div>
          <span className={styles.caption}>
            {filledPercent !== null ? `${filledPercent}% full` : "No capacity limit"}
            {summary.pendingApprovalCount > 0 &&
              ` and ${summary.pendingApprovalCount} pending`}
          </span>
        </div>

        <div className={styles.checkedIn}>
          <span className={styles.label}>Checked in</span>
          <div className={styles.valueRow}>
            <span className={styles.valueSmall}>{summary.checkedInCount}</span>
            <span className={styles.capacity}>
              of {summary.confirmedCount}
            </span>
          </div>
          <span className={styles.caption}>{summary.checkInRatePercent}%</span>
        </div>
      </div>

      {segments.length > 0 && (
        <>
          <div className={styles.bar} role="img" aria-label="Guests by ticket tier">
            {segments
              .filter((segment) => segment.widthPercent > 0)
              .map((segment) => (
                <span
                  key={segment.ticketTypeId}
                  className={styles.segment}
                  data-tone={segment.tone}
                  style={{ width: `${segment.widthPercent}%` }}
                  title={`${segment.name}: ${segment.sold}`}
                />
              ))}
          </div>

          <ul className={styles.legend}>
            {segments.map((segment) => (
              <li key={segment.ticketTypeId} className={styles.legendItem}>
                <span className={styles.dot} data-tone={segment.tone} />
                <span className={styles.legendName}>{segment.name}</span>
                <span className={styles.legendCount}>{segment.sold}</span>
                {segment.isSoldOut && (
                  <span className={styles.soldOut}>Sold out</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
