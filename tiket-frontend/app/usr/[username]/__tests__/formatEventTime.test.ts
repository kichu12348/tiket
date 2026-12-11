import { describe, expect, test } from "bun:test";
import { formatEventTime, formatJoined } from "../functions/formatEventTime";

const NOW = new Date("2026-06-15T12:00:00.000Z");

describe("formatEventTime", () => {
  test("today and tomorrow are named", () => {
    expect(formatEventTime("2026-06-15T15:30:00.000Z", "UTC", NOW)).toBe("Today, 3:30 PM");
    expect(formatEventTime("2026-06-16T07:00:00.000Z", "UTC", NOW)).toBe("Tomorrow, 7:00 AM");
  });

  test("later this year shows weekday, month and day", () => {
    expect(formatEventTime("2026-12-26T07:00:00.000Z", "UTC", NOW)).toBe("Sat, Dec 26, 7:00 AM");
  });

  test("past events in the same year read the same way", () => {
    expect(formatEventTime("2026-03-01T07:00:00.000Z", "UTC", NOW)).toBe("Sun, Mar 1, 7:00 AM");
  });

  test("another year adds the year", () => {
    expect(formatEventTime("2025-11-29T07:00:00.000Z", "UTC", NOW)).toBe(
      "Sat, Nov 29, 2025, 7:00 AM",
    );
  });

  test("reads the day and time in the event's timezone", () => {
    // 20:00 UTC on Jun 15 is already 01:30 on Jun 16 in India.
    expect(formatEventTime("2026-06-15T20:00:00.000Z", "Asia/Kolkata", NOW)).toBe(
      "Tomorrow, 1:30 AM",
    );
  });

  test("an unknown timezone falls back to UTC instead of throwing", () => {
    expect(formatEventTime("2026-06-16T07:00:00.000Z", "Not/AZone", NOW)).toBe(
      "Tomorrow, 7:00 AM",
    );
  });

  test("a broken date renders nothing", () => {
    expect(formatEventTime("nope", "UTC", NOW)).toBe("");
  });
});

describe("formatJoined", () => {
  test("month and year in UTC", () => {
    expect(formatJoined("2025-09-12T10:00:00.000Z")).toBe("September 2025");
    expect(formatJoined("2025-10-01T00:00:00.000Z")).toBe("October 2025");
  });

  test("a broken date renders nothing", () => {
    expect(formatJoined("nope")).toBe("");
  });
});
