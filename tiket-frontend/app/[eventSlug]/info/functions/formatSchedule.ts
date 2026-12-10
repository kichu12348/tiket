function isValidDate(date: Date): boolean {
  return !Number.isNaN(date.getTime());
}

/** Intl throws RangeError for an unknown zone; fall back to the viewer's zone. */
function safeFormat(
  date: Date,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
): string {
  try {
    return new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(
      date,
    );
  } catch {
    return new Intl.DateTimeFormat("en-US", options).format(date);
  }
}

export interface Schedule {
  monthShort: string;
  dayNumber: string;
  dateLabel: string;
  timeLabel: string;
}

/** Event date and time in the event's own timezone, not the viewer's. */
export function formatSchedule(
  startIso: string,
  endIso: string | null,
  timeZone: string,
): Schedule {
  const start = new Date(startIso);
  if (!isValidDate(start)) {
    return {
      monthShort: "TBA",
      dayNumber: "--",
      dateLabel: "Date TBA",
      timeLabel: "Time TBA",
    };
  }
  const time = (date: Date) =>
    safeFormat(date, timeZone, { hour: "numeric", minute: "2-digit" });
  const end = endIso ? new Date(endIso) : null;
  const startTime = time(start);
  return {
    monthShort: safeFormat(start, timeZone, { month: "short" }).toUpperCase(),
    dayNumber: safeFormat(start, timeZone, { day: "numeric" }),
    dateLabel: safeFormat(start, timeZone, {
      weekday: "long",
      month: "long",
      day: "numeric",
    }),
    timeLabel:
      end && isValidDate(end) ? `${startTime} - ${time(end)}` : startTime,
  };
}

/** "12 Mar 2026" in the given timezone. */
export function formatShortDate(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (!isValidDate(date)) return iso;
  return safeFormat(date, timeZone, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** "12 Mar 2026, 3:30 PM" in the given timezone. */
export function formatDateTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (!isValidDate(date)) return iso;
  return safeFormat(date, timeZone, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
