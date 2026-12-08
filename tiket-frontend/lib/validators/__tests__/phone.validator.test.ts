import { describe, expect, test } from "bun:test";
import { getPhoneError } from "../phone.validator";

describe("getPhoneError", () => {
  test("accepts valid international numbers", () => {
    expect(getPhoneError("+968 79241856")).toBeNull();
    expect(getPhoneError("+91 9876543210")).toBeNull();
    expect(getPhoneError("+14155552671")).toBeNull();
  });

  test("treats an empty value as valid so required checks stay separate", () => {
    expect(getPhoneError("")).toBeNull();
    expect(getPhoneError("   ")).toBeNull();
  });

  test("reports numbers that are too short or too long", () => {
    expect(getPhoneError("+91 98765")).toBe("Phone number is too short");
    expect(getPhoneError("+91 98765432101234567")).toBe(
      "Phone number is too long",
    );
  });

  test("rejects numbers without a country code and unknown country codes", () => {
    expect(getPhoneError("9876543210")).toBe(
      "Enter a valid phone number with its country code",
    );
    expect(getPhoneError("+999 1234567")).toBe(
      "Enter a valid phone number with its country code",
    );
  });

  test("rejects numbers of a plausible length that do not exist", () => {
    expect(getPhoneError("+968 12345678")).toBe("Enter a valid phone number");
  });
});
