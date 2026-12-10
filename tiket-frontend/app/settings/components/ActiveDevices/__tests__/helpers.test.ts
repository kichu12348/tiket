import { describe, expect, test } from "bun:test";
import { deviceLabel } from "../functions/deviceLabel";
import { formatSignedIn } from "../functions/formatSignedIn";

const NOW = Date.parse("2026-06-15T12:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe("deviceLabel", () => {
  test("joins browser and OS", () => {
    expect(deviceLabel({ browser: "Chrome", os: "Windows" })).toBe("Chrome on Windows");
  });

  test("uses whichever half is known", () => {
    expect(deviceLabel({ browser: "Chrome", os: "Unknown" })).toBe("Chrome");
    expect(deviceLabel({ browser: "Unknown", os: "Linux" })).toBe("Linux");
  });

  test("falls back when nothing is known", () => {
    expect(deviceLabel({ browser: "Unknown", os: "Unknown" })).toBe("Unknown device");
  });
});

describe("formatSignedIn", () => {
  test("reads naturally at each scale", () => {
    expect(formatSignedIn(ago(10_000), NOW)).toBe("Signed in just now");
    expect(formatSignedIn(ago(5 * MIN), NOW)).toBe("Signed in 5 minutes ago");
    expect(formatSignedIn(ago(1 * MIN), NOW)).toBe("Signed in 1 minute ago");
    expect(formatSignedIn(ago(3 * HOUR), NOW)).toBe("Signed in 3 hours ago");
    expect(formatSignedIn(ago(1 * DAY), NOW)).toBe("Signed in yesterday");
    expect(formatSignedIn(ago(3 * DAY), NOW)).toBe("Signed in 3 days ago");
  });

  test("a future timestamp reads as just now", () => {
    expect(formatSignedIn(new Date(NOW + 5 * MIN).toISOString(), NOW)).toBe(
      "Signed in just now",
    );
  });

  test("a broken timestamp renders nothing", () => {
    expect(formatSignedIn("nope", NOW)).toBe("");
  });
});
