import { describe, expect, it } from "bun:test";
import { formatHostNames } from "../formatHostNames";
import { AVATAR_TONE_COUNT, getAvatarTone } from "../getAvatarTone";
import { getInitials } from "../getInitials";

describe("formatHostNames", () => {
  it("joins up to three names and counts the rest", () => {
    expect(formatHostNames(["Ann"])).toBe("Ann");
    expect(formatHostNames(["Ann", "Ben"])).toBe("Ann & Ben");
    expect(formatHostNames(["Ann", "Ben", "Cy"])).toBe("Ann, Ben & Cy");
    expect(formatHostNames(["Ann", "Ben", "Cy", "Di"])).toBe("Ann, Ben, Cy & 1 other");
    expect(formatHostNames(["Ann", "Ben", "Cy", "Di", "Ed"])).toBe("Ann, Ben, Cy & 2 others");
  });
});

describe("getInitials", () => {
  it("uses the first letters of up to two words and falls back to H", () => {
    expect(getInitials("Bob Builder the Third")).toBe("BB");
    expect(getInitials("carol")).toBe("C");
    expect(getInitials("   ")).toBe("H");
  });
});

describe("getAvatarTone", () => {
  it("is stable for a seed and stays within the palette", () => {
    expect(getAvatarTone("user-1")).toBe(getAvatarTone("user-1"));
    for (const seed of ["a", "user-2", "org-1", "é", ""]) {
      const tone = getAvatarTone(seed);
      expect(tone).toBeGreaterThanOrEqual(0);
      expect(tone).toBeLessThan(AVATAR_TONE_COUNT);
    }
  });
});