const DAY_MS = 24 * 60 * 60 * 1000;

const safeZone = (timeZone: string): string => {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
};

/** "2026-06-15" for the calendar day `date` falls on in `timeZone`. */
const dayKey = (date: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

/**
 * "Tomorrow, 7:00 AM", "Sat, Dec 26, 7:00 AM", or with the year when it isn't
 * this year. Day and time are read in the event's own timezone.
 */
export function formatEventTime(
  iso: string,
  timezone: string,
  now: Date = new Date(),
): string {
  const start = new Date(iso);
  if (Number.isNaN(start.getTime())) return "";
  const timeZone = safeZone(timezone);

  const time = new Intl.DateTimeFormat("en", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(start);

  const key = dayKey(start, timeZone);
  if (key === dayKey(now, timeZone)) return `Today, ${time}`;
  if (key === dayKey(new Date(now.getTime() + DAY_MS), timeZone)) {
    return `Tomorrow, ${time}`;
  }

  const sameYear =
    new Intl.DateTimeFormat("en", { timeZone, year: "numeric" }).format(start) ===
    new Intl.DateTimeFormat("en", { timeZone, year: "numeric" }).format(now);
  const day = new Intl.DateTimeFormat("en", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(start);
  return `${day}, ${time}`;
}

/** "September 2025" for the month the account was created, in UTC. */
export function formatJoined(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(date);
}
