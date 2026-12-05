import { useMemo, useState } from "react";
import type { DailyRevenuePoint, TierRevenueSummary } from "@/types/commerce";
import { formatMoney } from "@/lib/money";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { TrendingUp, ChevronDown } from "lucide-react";
import styles from "./FinanceCharts.module.css";

export interface FinanceChartsProps {
  dailyRevenueSeries?: DailyRevenuePoint[];
  revenueByTier?: TierRevenueSummary[];
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name: string;
    value: number;
    payload: {
      date: string;
      formattedDate: string;
      grossPaise: number;
      netPaise: number;
      ordersCount: number;
    };
  }>;
}

function CustomTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const data = payload[0].payload;

  return (
    <div className={styles.customTooltip}>
      <span className={styles.tooltipDate}>{data.formattedDate}</span>
      <div className={styles.tooltipItem}>
        <span className={styles.tooltipLabel}>Net</span>
        <span className={styles.tooltipValue}>
          {formatMoney(data.netPaise)}
        </span>
      </div>
      <div className={styles.tooltipItem}>
        <span className={styles.tooltipLabel}>Gross</span>
        <span className={styles.tooltipValue}>
          {formatMoney(data.grossPaise)}
        </span>
      </div>
      <div className={styles.tooltipItem}>
        <span className={styles.tooltipLabel}>Orders</span>
        <span className={styles.tooltipValue}>{data.ordersCount}</span>
      </div>
    </div>
  );
}

function formatChartDate(date: string): string {
  const parts = date.split("-");
  if (parts.length !== 3) return date;
  const parsed = new Date(
    Number(parts[0]),
    Number(parts[1]) - 1,
    Number(parts[2]),
  );
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
}

export default function FinanceCharts({
  dailyRevenueSeries = [],
  revenueByTier = [],
}: FinanceChartsProps) {
  const [showTiers, setShowTiers] = useState(false);

  const chartData = useMemo(
    () =>
      dailyRevenueSeries.map((pt) => ({
        date: pt.date,
        formattedDate: formatChartDate(pt.date),
        net: pt.netPaise / 100,
        grossPaise: pt.grossPaise,
        netPaise: pt.netPaise,
        ordersCount: pt.ordersCount,
      })),
    [dailyRevenueSeries],
  );

  const hasSales = chartData.some((pt) => pt.grossPaise > 0);

  return (
    <div className={styles.chartCard} data-testid="finance-charts">
      <div className={styles.cardHeader}>
        <h3 className={styles.chartTitle}>Net Revenue</h3>
        <p className={styles.chartSubtitle}>Daily earnings after fees</p>
      </div>

      <div className={styles.chartContainer}>
        {!hasSales ? (
          <div className={styles.emptyState}>
            <TrendingUp size={28} className={styles.emptyIcon} />
            <span>No paid ticket sales in this date range yet.</span>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={chartData}
              margin={{ top: 10, right: 8, left: -12, bottom: 0 }}
            >
              <defs>
                <linearGradient id="netGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    style={{ stopColor: "var(--text-primary)" }}
                    stopOpacity={0.25}
                  />
                  <stop
                    offset="95%"
                    style={{ stopColor: "var(--text-primary)" }}
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="formattedDate"
                stroke="var(--text-muted)"
                fontSize={11}
                minTickGap={24}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="var(--text-muted)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={(val) => `₹${val}`}
              />
              <Tooltip content={<CustomTooltip />} />
              <Area
                type="monotone"
                dataKey="net"
                stroke="var(--text-primary)"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#netGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {revenueByTier.length > 0 && (
        <div className={styles.tierSection}>
          <button
            type="button"
            className={styles.tierToggle}
            onClick={() => setShowTiers((prev) => !prev)}
            aria-expanded={showTiers}
            data-testid="toggle-tier-breakdown"
          >
            <span>By ticket tier</span>
            <ChevronDown
              size={16}
              className={showTiers ? styles.chevronOpen : styles.chevron}
            />
          </button>

          {showTiers && (
            <div className={styles.tierList}>
              {revenueByTier.map((tier) => (
                <div key={tier.ticketTypeId} className={styles.tierRow}>
                  <div className={styles.tierInfo}>
                    <span className={styles.tierName}>
                      {tier.ticketTypeName}
                    </span>
                    <span className={styles.tierSold}>
                      {tier.ticketsSold}{" "}
                      {tier.ticketsSold === 1 ? "ticket" : "tickets"} sold
                    </span>
                  </div>
                  <span className={styles.tierNet}>
                    {formatMoney(tier.netPaise)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
