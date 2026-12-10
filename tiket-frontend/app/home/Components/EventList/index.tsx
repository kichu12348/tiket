import { Fragment, useState, type ReactNode } from "react";
import { useInView } from "react-intersection-observer";
import styles from "./EventList.module.css";

/* ── Formatters ──────────────────────────────── */

const dayFormatter = new Intl.DateTimeFormat("en", { weekday: "long" });
const monthDayFormatter = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
});

function getDateLabel(date: Date) {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === tomorrow.toDateString()) return "Tomorrow";
  return monthDayFormatter.format(date);
}

function getDateKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

/* ── Group items by day ──────────────────────── */

interface DateGroupData<T> {
  date: Date;
  items: T[];
}

function groupByDay<T>(items: T[], getStartDate: (item: T) => string) {
  const map: Record<string, DateGroupData<T>> = {};
  for (const item of items) {
    const date = new Date(getStartDate(item));
    const key = getDateKey(date);
    if (!map[key]) map[key] = { date, items: [] };
    map[key].items.push(item);
  }
  return Object.values(map)
    .map((g) => ({
      ...g,
      items: g.items.sort(
        (a, b) =>
          new Date(getStartDate(a)).getTime() -
          new Date(getStartDate(b)).getTime(),
      ),
    }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

/* ── Single day section ──────────────────────── */

interface DateGroupProps<T> {
  group: DateGroupData<T>;
  getKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
}

function DateGroup<T>({ group, getKey, renderItem }: DateGroupProps<T>) {
  const [isStuck, setIsStuck] = useState(false);

  /**
   * A zero-height sentinel sits at the top of the section.
   * When it exits the viewport FROM THE TOP (boundingClientRect.top < 0),
   * the sticky header has "stuck" → apply pill styles.
   * react-intersection-observer handles the native IntersectionObserver wiring.
   */
  const { ref: sentinelRef } = useInView({
    threshold: 0,
    onChange(inView, entry) {
      if (!inView && entry.boundingClientRect.top < 0) {
        setIsStuck(true);
      } else {
        setIsStuck(false);
      }
    },
  });

  return (
    <section className={styles.group}>
      {/* Sentinel — watched, triggers stuck state */}
      <div ref={sentinelRef} className={styles.sentinel} aria-hidden="true" />

      {/* Sticky date header */}
      <div
        className={`${styles.dateHeader}${isStuck ? ` ${styles.stuck}` : ""}`}
      >
        <span className={styles.dot} aria-hidden="true" />
        <span className={styles.dateLabel}>{getDateLabel(group.date)}</span>
        <span className={styles.weekday}>
          {dayFormatter.format(group.date)}
        </span>
      </div>

      {/* Cards */}
      <div className={styles.cards}>
        {group.items.map((item) => (
          <Fragment key={getKey(item)}>{renderItem(item)}</Fragment>
        ))}
      </div>
    </section>
  );
}

/* ── EventList ───────────────────────────────── */

interface EventListProps<T> {
  items: T[];
  getKey: (item: T) => string;
  getStartDate: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  label?: string;
}

export default function EventList<T>({
  items,
  getKey,
  getStartDate,
  renderItem,
  label = "Event timeline",
}: EventListProps<T>) {
  const groups = groupByDay(items, getStartDate);
  return (
    <div className={styles.timeline} aria-label={label}>
      {groups.map((group) => (
        <DateGroup
          key={getDateKey(group.date)}
          group={group}
          getKey={getKey}
          renderItem={renderItem}
        />
      ))}
    </div>
  );
}
