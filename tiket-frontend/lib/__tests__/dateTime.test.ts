import { describe, expect, test } from "bun:test";
import { clampToMin, isBeforeMinute } from "@/lib/dateTime";

const at = (h: number, m: number, s = 0) =>
  new Date(2026, 0, 5, h, m, s).toISOString();

describe("isBeforeMinute", () => {
  test("compares to the minute and ignores seconds", () => {
    expect(isBeforeMinute(at(9, 0, 5), at(9, 0, 50))).toBe(false);
    expect(isBeforeMinute(at(9, 0), at(9, 1))).toBe(true);
    expect(isBeforeMinute(at(9, 1), at(9, 0))).toBe(false);
  });
});

describe("clampToMin", () => {
  test("returns the minimum when the value is earlier", () => {
    expect(clampToMin(at(8, 0), at(9, 0))).toBe(at(9, 0));
  });

  test("returns the value when it is not earlier", () => {
    expect(clampToMin(at(9, 0, 30), at(9, 0))).toBe(at(9, 0, 30));
    expect(clampToMin(at(10, 0), at(9, 0))).toBe(at(10, 0));
  });
});
