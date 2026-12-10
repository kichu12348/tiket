import { describe, expect, test } from "bun:test";
import {
  MAX_AVATAR_BYTES,
  hasProfileErrors,
  normalizeUsername,
  validateAvatarFile,
  validateProfileDraft,
  validateUsername,
  type ProfileDraft,
} from "../profile";

const valid: ProfileDraft = {
  name: "Ada Lovelace",
  username: "ada",
  bio: "",
  socialLinks: {},
};

describe("validateAvatarFile", () => {
  test("accepts JPEG, PNG and WebP up to exactly 1 MB", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      expect(validateAvatarFile({ type, size: MAX_AVATAR_BYTES })).toBeNull();
    }
  });

  test("rejects 1 MB + 1 byte", () => {
    expect(
      validateAvatarFile({ type: "image/png", size: MAX_AVATAR_BYTES + 1 }),
    ).toBe("Photo must be 1 MB or smaller.");
  });

  test("rejects SVG, GIF, PDF and empty files", () => {
    for (const type of ["image/svg+xml", "image/gif", "application/pdf", ""]) {
      expect(validateAvatarFile({ type, size: 100 })).toBe(
        "Use a JPEG, PNG or WebP image.",
      );
    }
    expect(validateAvatarFile({ type: "image/png", size: 0 })).toBe(
      "That file is empty.",
    );
  });
});

describe("username", () => {
  test("normalizes case, spaces and a leading @", () => {
    expect(normalizeUsername("  @Ada_L ")).toBe("ada_l");
  });

  test("accepts 3 and 30 characters and legacy hex slugs", () => {
    expect(validateUsername("abc")).toBeNull();
    expect(validateUsername("a".repeat(30))).toBeNull();
    expect(validateUsername("0123456789abcdef")).toBeNull();
  });

  test("rejects too short, too long, bad characters and bad first character", () => {
    for (const bad of ["ab", "a".repeat(31), "has space", "a.b", "_abc", "-abc", ""]) {
      expect(validateUsername(bad)).not.toBeNull();
    }
  });

  test("rejects reserved names in any case", () => {
    expect(validateUsername("Settings")).toBe("That username is not available.");
    expect(validateUsername("usr")).toBe("That username is not available.");
  });
});

describe("validateProfileDraft", () => {
  test("a valid draft has no errors", () => {
    expect(hasProfileErrors(validateProfileDraft(valid))).toBe(false);
  });

  test("requires a name and caps its length", () => {
    expect(validateProfileDraft({ ...valid, name: "   " }).name).toBe(
      "Name is required.",
    );
    expect(
      validateProfileDraft({ ...valid, name: "x".repeat(256) }).name,
    ).toBe("Name is too long.");
  });

  test("caps the bio at 500 characters", () => {
    expect(
      validateProfileDraft({ ...valid, bio: "x".repeat(500) }).bio,
    ).toBeUndefined();
    expect(
      validateProfileDraft({ ...valid, bio: "x".repeat(501) }).bio,
    ).toBeString();
  });

  test("flags a dangerous social link but accepts handles", () => {
    const errors = validateProfileDraft({
      ...valid,
      socialLinks: { website: "javascript:alert(1)", instagram: "@ada" },
    });
    expect(errors.website).toBeString();
    expect(errors.instagram).toBeUndefined();
  });

  test("empty social links are fine", () => {
    expect(
      hasProfileErrors(
        validateProfileDraft({
          ...valid,
          socialLinks: { website: "", twitter: null },
        }),
      ),
    ).toBe(false);
  });
});
