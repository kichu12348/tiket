import type { AttendeeStatsData } from "@/types/attendee";
import styles from "./AttendeeStats.module.css";

interface AttendeeStatsProps {
  stats: AttendeeStatsData | null;
  isLoading: boolean;
}

export default function AttendeeStats({
  stats,
  isLoading,
}: AttendeeStatsProps) {
  if (isLoading || !stats) {
    return null;
  }

  const checkInPercent =
    stats.totalAttendees > 0
      ? Math.round((stats.checkedInCount / stats.totalAttendees) * 100)
      : 0;

  return (
    <div className={styles.grid}>
      <div className={styles.card}>
        <span className={styles.label}>Total Registered</span>
        <span className={styles.value}>{stats.totalAttendees}</span>
      </div>

      <div className={styles.card}>
        <span className={styles.label}>Checked In</span>
        <div className={styles.valueRow}>
          <span className={styles.value}>{stats.checkedInCount}</span>
          <span className={styles.subtext}>{checkInPercent}%</span>
        </div>
      </div>
    </div>
  );
}
