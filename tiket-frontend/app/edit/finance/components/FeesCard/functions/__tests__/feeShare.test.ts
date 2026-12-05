import { describe, expect, test } from "bun:test";
import { feeShareOfGross } from "../feeShare";

describe("feeShareOfGross", () => {
  test("returns fees as a percentage of gross sales with two decimals", () => {
    expect(feeShareOfGross(20000, 250000)).toBe("8.00");
    expect(feeShareOfGross(1, 3)).toBe("33.33");
  });

  test("returns 0.00 instead of dividing by zero gross sales", () => {
    expect(feeShareOfGross(500, 0)).toBe("0.00");
    expect(feeShareOfGross(0, 0)).toBe("0.00");
  });
});