export type TimePeriod = "AM" | "PM";
export type TimeSegmentName = "hour" | "minute" | "period";

export interface TimeParts {
  hour12: number;
  minute: number;
  period: TimePeriod;
}

export interface DigitResult {
  parts: TimeParts;
  /** Digits still pending for the active segment ("" when it is complete). */
  buffer: string;
  /** Move to the next segment. */
  advance: boolean;
  /** A digit that did not fit the hour and must be typed into the minutes. */
  carry?: string;
}

export const SEGMENT_ORDER: TimeSegmentName[] = ["hour", "minute", "period"];

export const pad2 = (n: number): string => String(n).padStart(2, "0");

export function toTimeParts(date: Date): TimeParts {
  const h24 = date.getHours();
  return {
    hour12: h24 % 12 === 0 ? 12 : h24 % 12,
    minute: date.getMinutes(),
    period: h24 >= 12 ? "PM" : "AM",
  };
}

export function to24Hour(hour12: number, period: TimePeriod): number {
  return (hour12 % 12) + (period === "PM" ? 12 : 0);
}

export function formatTime12(h24: number, minute: number): string {
  const { hour12, period } = toTimeParts(new Date(2000, 0, 1, h24, minute));
  return `${pad2(hour12)}:${pad2(minute)} ${period}`;
}

/** Steps the hour through 1..12, wrapping at both ends. */
export function stepHour(hour12: number, delta: 1 | -1): number {
  return ((hour12 - 1 + delta + 12) % 12) + 1;
}

/** Steps the minute through 0..59, wrapping at both ends. */
export function stepMinute(minute: number, delta: 1 | -1): number {
  return (minute + delta + 60) % 60;
}

export function togglePeriod(period: TimePeriod): TimePeriod {
  return period === "AM" ? "PM" : "AM";
}

/**
 * Applies one typed digit to the hour. Only 1..12 can ever be produced:
 * 2-9 complete the hour at once, 0 and 1 wait for a second digit, and a
 * second digit that would exceed 12 moves on to the minutes instead.
 */
export function typeHourDigit(
  parts: TimeParts,
  buffer: string,
  digit: string,
): DigitResult {
  if (buffer) {
    const n = Number(buffer + digit);
    if (n >= 1 && n <= 12) {
      return {
        parts: { ...parts, hour12: n },
        buffer: "",
        advance: true,
      };
    }
    if (buffer === "1") {
      return { parts, buffer: "", advance: true, carry: digit };
    }
    // "00": start over with the new digit
    return typeHourDigit(parts, "", digit);
  }

  const n = Number(digit);
  if (n === 0) return { parts, buffer: "0", advance: false };
  if (n === 1) {
    return { parts: { ...parts, hour12: 1 }, buffer: "1", advance: false };
  }
  return { parts: { ...parts, hour12: n }, buffer: "", advance: true };
}

/**
 * Applies one typed digit to the minute. Only 0..59 can ever be produced:
 * 6-9 complete the minute at once, 0-5 wait for a second digit.
 */
export function typeMinuteDigit(
  parts: TimeParts,
  buffer: string,
  digit: string,
): DigitResult {
  if (buffer) {
    return {
      parts: { ...parts, minute: Number(buffer + digit) },
      buffer: "",
      advance: true,
    };
  }

  const n = Number(digit);
  if (n >= 6) {
    return { parts: { ...parts, minute: n }, buffer: "", advance: true };
  }
  return { parts: { ...parts, minute: n }, buffer: digit, advance: false };
}

export interface TimeOption {
  h: number;
  m: number;
  label: string;
}

/** Every half hour of the day, labelled in 12-hour format. */
export function buildTimeOptions(): TimeOption[] {
  const options: TimeOption[] = [];
  for (let h = 0; h < 24; h++) {
    for (let m = 0; m < 60; m += 30) {
      options.push({ h, m, label: formatTime12(h, m) });
    }
  }
  return options;
}
