import { useState, useMemo } from "react";
import { format, parseISO, subDays } from "date-fns";
import type { DailySeriesItem } from "@/types/attendee";
import { Clock } from "lucide-react";
import styles from "./InsightsCharts.module.css";

interface InsightsChartsProps {
  dailySeries: DailySeriesItem[];
}

type RangeType = "7d" | "30d" | "all";

const RANGES: RangeType[] = ["7d", "30d", "all"];

const SVG_WIDTH = 640;
const SVG_HEIGHT = 220;
const PADDING_X = 40;
const PADDING_TOP = 20;
const PADDING_BOTTOM = 40;
const CHART_WIDTH = SVG_WIDTH - PADDING_X * 2;
const CHART_HEIGHT = SVG_HEIGHT - PADDING_TOP - PADDING_BOTTOM;

function formatDay(date: string, pattern: string): string {
  try {
    return format(parseISO(date), pattern);
  } catch {
    return date;
  }
}

export default function InsightsCharts({ dailySeries }: InsightsChartsProps) {
  const [range, setRange] = useState<RangeType>("30d");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const filteredSeries = useMemo(() => {
    if (!dailySeries || dailySeries.length === 0) return [];
    if (range === "all") return dailySeries;

    const daysCount = range === "7d" ? 7 : 30;
    const cutoffDate = subDays(new Date(), daysCount);
    const filtered = dailySeries.filter((item) => {
      try {
        return parseISO(item.date) >= cutoffDate;
      } catch {
        return true;
      }
    });
    return filtered.length > 0 ? filtered : dailySeries.slice(-daysCount);
  }, [dailySeries, range]);

  const total = useMemo(
    () => filteredSeries.reduce((sum, item) => sum + item.registrations, 0),
    [filteredSeries],
  );

  const maxValue = useMemo(() => {
    const max = Math.max(0, ...filteredSeries.map((d) => d.registrations));
    return max > 0 ? max : 10;
  }, [filteredSeries]);

  const points = useMemo(
    () =>
      filteredSeries.map((item, index) => {
        const x =
          filteredSeries.length === 1
            ? PADDING_X + CHART_WIDTH / 2
            : PADDING_X + (index / (filteredSeries.length - 1)) * CHART_WIDTH;
        const y =
          PADDING_TOP +
          CHART_HEIGHT -
          (item.registrations / maxValue) * CHART_HEIGHT;
        return { x, y, value: item.registrations, date: item.date };
      }),
    [filteredSeries, maxValue],
  );

  const bottomY = PADDING_TOP + CHART_HEIGHT;
  const linePath =
    points.length === 1
      ? `M ${PADDING_X} ${points[0]!.y} L ${PADDING_X + CHART_WIDTH} ${points[0]!.y}`
      : points
          .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
          .join(" ");
  const areaPath =
    points.length === 0
      ? ""
      : points.length === 1
        ? `${linePath} L ${PADDING_X + CHART_WIDTH} ${bottomY} L ${PADDING_X} ${bottomY} Z`
        : `${linePath} L ${points[points.length - 1]!.x} ${bottomY} L ${points[0]!.x} ${bottomY} Z`;

  const labelIndices = useMemo(() => {
    if (points.length === 0) return [];
    const step = Math.max(1, Math.floor(points.length / 5));
    const indices: number[] = [];
    for (let i = 0; i < points.length; i += step) indices.push(i);
    if (indices[indices.length - 1] !== points.length - 1) {
      indices.push(points.length - 1);
    }
    return indices;
  }, [points]);

  const hovered = hoveredIndex !== null ? points[hoveredIndex] : undefined;

  return (
    <div className={styles.insightsWrapper}>
      <div className={styles.chartCard}>
        <div className={styles.chartHeader}>
          <div className={styles.headlineMetrics}>
            <span className={styles.headlineValue}>
              {total.toLocaleString("en-IN")}
            </span>
            <span className={styles.headlineLabel}>
              total registrations (
              {range === "all" ? "all time" : `last ${range}`})
            </span>
          </div>

          <div className={styles.rangeSwitcher}>
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                className={`${styles.rangeBtn} ${
                  range === r ? styles.activeRange : ""
                }`}
                onClick={() => setRange(r)}
              >
                {r.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.svgContainer}>
          {points.length === 0 ? (
            <div className={styles.emptyChart}>
              <Clock size={28} />
              <span>No registrations in this period yet</span>
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
              className={styles.svgChart}
              preserveAspectRatio="xMidYMid meet"
              onMouseLeave={() => setHoveredIndex(null)}
            >
              {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
                const y = PADDING_TOP + CHART_HEIGHT * pct;
                return (
                  <line
                    key={pct}
                    x1={PADDING_X}
                    y1={y}
                    x2={SVG_WIDTH - PADDING_X}
                    y2={y}
                    stroke="var(--border-subtle)"
                    strokeWidth="1"
                  />
                );
              })}

              <path d={areaPath} fill="var(--color-soft-bg-subtle)" />
              <path
                d={linePath}
                fill="none"
                stroke="var(--text-primary)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {hovered && (
                <line
                  x1={hovered.x}
                  y1={PADDING_TOP}
                  x2={hovered.x}
                  y2={bottomY}
                  stroke="var(--text-muted)"
                  strokeWidth="1.5"
                />
              )}

              {points.map((pt, idx) => (
                <circle
                  key={pt.date}
                  cx={pt.x}
                  cy={pt.y}
                  r={hoveredIndex === idx ? 6 : 4}
                  fill={
                    hoveredIndex === idx
                      ? "var(--text-primary)"
                      : "var(--color-bg-base)"
                  }
                  stroke="var(--text-primary)"
                  strokeWidth="2"
                  className={styles.chartPoint}
                  onMouseEnter={() => setHoveredIndex(idx)}
                />
              ))}

              {labelIndices.map((idx) => (
                <text
                  key={idx}
                  x={points[idx]!.x}
                  y={SVG_HEIGHT - 12}
                  textAnchor="middle"
                  fill="var(--text-muted)"
                  fontSize="11"
                  fontFamily="inherit"
                >
                  {formatDay(points[idx]!.date, "MMM d")}
                </text>
              ))}
            </svg>
          )}

          {hovered && (
            <div
              className={styles.tooltip}
              style={{
                left: `${(hovered.x / SVG_WIDTH) * 100}%`,
                top: `${(hovered.y / SVG_HEIGHT) * 100}%`,
              }}
            >
              <div className={styles.tooltipDate}>
                {formatDay(hovered.date, "EEEE, MMM d, yyyy")}
              </div>
              <div className={styles.tooltipValue}>
                {hovered.value.toLocaleString("en-IN")} registrations
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
