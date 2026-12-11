import { describe, expect, test } from "bun:test";
import { buildPasswordPayload } from "../../passwordPayload";
import {
  emptyPasswordDraft,
  hasPasswordErrors,
  validatePasswordDraft,
  type PasswordDraft,
} from "../password";

const draft = (overrides: Partial<PasswordDraft> = {}): PasswordDraft => ({
  ...emptyPasswordDraft,
  newPassword: "correct horse",
  confirmPassword: "correct horse",
  ...overrides,
});

describe("validatePasswordDraft", () => {
  test("set and reset need a 6-digit code, not a current password", () => {
    for (const mode of ["set", "reset"] as const) {
      expect(validatePasswordDraft(mode, draft({ code: "123456" }))).toEqual({});
      expect(validatePasswordDraft(mode, draft()).code).toBe(
        "Enter the 6-digit code from your email.",
      );
      expect(validatePasswordDraft(mode, draft({ code: "12345" })).code).toBeString();
      expect(validatePasswordDraft(mode, draft({ code: "12a456" })).code).toBeString();
      expect(validatePasswordDraft(mode, draft({ code: "1234567" })).code).toBeString();
    }
  });

  test("a code with surrounding spaces is accepted", () => {
    expect(validatePasswordDraft("set", draft({ code: " 123456 " })).code).toBeUndefined();
  });

  test("change needs the current password, not a code", () => {
    expect(
      validatePasswordDraft("change", draft({ currentPassword: "old one" })),
    ).toEqual({});
    expect(validatePasswordDraft("change", draft()).currentPassword).toBe(
      "Enter your current password.",
    );
    expect(validatePasswordDraft("change", draft()).code).toBeUndefined();
  });

  test("new password length is 8 to 128", () => {
    const ok = { code: "123456" };
    expect(
      validatePasswordDraft("set", draft({ ...ok, newPassword: "x".repeat(7), confirmPassword: "x".repeat(7) })).newPassword,
    ).toBe("Use at least 8 characters.");
    expect(
      validatePasswordDraft("set", draft({ ...ok, newPassword: "x".repeat(8), confirmPassword: "x".repeat(8) })).newPassword,
    ).toBeUndefined();
    expect(
      validatePasswordDraft("set", draft({ ...ok, newPassword: "x".repeat(128), confirmPassword: "x".repeat(128) })).newPassword,
    ).toBeUndefined();
    expect(
      validatePasswordDraft("set", draft({ ...ok, newPassword: "x".repeat(129), confirmPassword: "x".repeat(129) })).newPassword,
    ).toBe("Use 128 characters or fewer.");
  });

  test("the confirmation must match", () => {
    expect(
      validatePasswordDraft("set", draft({ code: "123456", confirmPassword: "different" })).confirmPassword,
    ).toBe("Passwords don't match.");
  });

  test("hasPasswordErrors", () => {
    expect(hasPasswordErrors({})).toBe(false);
    expect(hasPasswordErrors({ code: "x" })).toBe(true);
  });
});

describe("buildPasswordPayload", () => {
  test("change sends the current password and no code", () => {
    expect(
      buildPasswordPayload("change", draft({ currentPassword: "old one", code: "123456" })),
    ).toEqual({ newPassword: "correct horse", currentPassword: "old one" });
  });

  test("set and reset send the trimmed code and no current password", () => {
    for (const mode of ["set", "reset"] as const) {
      expect(
        buildPasswordPayload(mode, draft({ currentPassword: "old one", code: " 123456 " })),
      ).toEqual({ newPassword: "correct horse", code: "123456" });
    }
  });
});
