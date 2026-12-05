import type { OperationsSummary, TierCheckInStat } from "@/types/operations";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { UserCheck, Users, Clock } from "lucide-react";
import styles from "./OperationsStats.module.css";

export interface OperationsStatsProps {
  summary?: OperationsSummary | null;
  loading?: boolean;
}

function getTierModeLabel(tier: TierCheckInStat): string {
  if (tier.multiDayCheckIn) {
    if (tier.maxCheckInsPerDay && tier.maxCheckInsPerDay > 0) {
      return `Multi-Day · ${tier.maxCheckInsPerDay}/day`;
    }
    return "Multi-Day · Unlimited";
  }
  return "Single-Use";
}

function toPercent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export default function OperationsStats({
  summary,
  loading = false,
}: OperationsStatsProps) {
  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.kpiGrid}>
          {[1, 2, 3].map((i) => (
            <div key={i} className={styles.kpiCard}>
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-2 w-full rounded-full" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const totalTickets = summary?.totalTickets ?? 0;
  const checkedInTotal = summary?.checkedInTotal ?? 0;
  const pendingApprovals = summary?.pendingApprovals ?? 0;
  const remainingArrivals = Math.max(0, totalTickets - checkedInTotal);
  const tiers = summary?.tiers ?? [];
  const totalCheckInPercent = toPercent(checkedInTotal, totalTickets);

  return (
    <div className={styles.container}>
      <div className={styles.kpiGrid}>
        <div className={`${styles.kpiCard} ${styles.kpiCardWide}`}>
          <div className={styles.kpiHeader}>
            <span className={styles.kpiLabel}>Checked In</span>
            <UserCheck size={16} className={styles.kpiIcon} />
          </div>
          <div className={styles.kpiValueRow}>
            <span className={styles.kpiValue}>{checkedInTotal}</span>
            <span className={styles.kpiSubtext}>of {totalTickets}</span>
          </div>
          <div className={styles.progressRow}>
            <Progress
              value={totalCheckInPercent}
              className={styles.progressBar}
            />
            <span className={styles.progressPercent}>
              {totalCheckInPercent}%
            </span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiHeader}>
            <span className={styles.kpiLabel}>Remaining Arrivals</span>
            <Users size={16} className={styles.kpiIcon} />
          </div>
          <div className={styles.kpiValueRow}>
            <span className={styles.kpiValue}>{remainingArrivals}</span>
          </div>
          <span className={styles.kpiSubtext}>
            Ticket holders yet to arrive
          </span>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiHeader}>
            <span className={styles.kpiLabel}>Pending Approvals</span>
            <Clock
              size={16}
              className={
                pendingApprovals > 0 ? styles.kpiIconWarning : styles.kpiIcon
              }
            />
          </div>
          <div className={styles.kpiValueRow}>
            <span className={styles.kpiValue}>{pendingApprovals}</span>
          </div>
          <span className={styles.kpiSubtext}>
            {pendingApprovals > 0
              ? "Waiting for your decision"
              : "All registrations processed"}
          </span>
        </div>
      </div>

      {tiers.length > 0 && (
        <div className={styles.tierSection}>
          <h3 className={styles.sectionTitle}>
            Check-In Progress by Ticket Tier
          </h3>
          <div className={styles.tierList}>
            {tiers.map((tier) => {
              const tierPercent = toPercent(tier.checkedIn, tier.total);
              return (
                <div key={tier.ticketTypeId} className={styles.tierRow}>
                  <div className={styles.tierHeader}>
                    <div className={styles.tierTitleBlock}>
                      <span className={styles.tierName}>{tier.name}</span>
                      <span className={styles.tierMode}>
                        {getTierModeLabel(tier)}
                      </span>
                    </div>
                    <span className={styles.tierCount}>
                      <span className={styles.tierCountStrong}>
                        {tier.checkedIn}
                      </span>{" "}
                      / {tier.total}
                      <span className={styles.tierPercent}>{tierPercent}%</span>
                    </span>
                  </div>
                  <Progress
                    value={tierPercent}
                    className={styles.progressBar}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
