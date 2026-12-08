import { describe, expect, test } from "bun:test";
import { getCountryFromPhone, getPrimaryDialCode } from "../phoneCountry";

const countries = [
  { code: "IN", dial_code: "+91" },
  { code: "OM", dial_code: "+968" },
  { code: "US", dial_code: "+1" },
  { code: "CA", dial_code: "+1" },
  { code: "JM", dial_code: "+1 876" },
  { code: "DO", dial_code: "+1 809, +1 829, +1 849" },
];
const india = countries[0]!;

describe("getPrimaryDialCode", () => {
  test("uses the first code without spaces", () => {
    expect(getPrimaryDialCode({ code: "OM", dial_code: "+968" })).toBe("+968");
    expect(getPrimaryDialCode({ code: "JM", dial_code: "+1 876" })).toBe("+1876");
    expect(
      getPrimaryDialCode({ code: "DO", dial_code: "+1 809, +1 829, +1 849" }),
    ).toBe("+1809");
    expect(getPrimaryDialCode({ code: "XX" })).toBe("");
  });
});

describe("getCountryFromPhone", () => {
  test("restores the country from the stored number", () => {
    expect(getCountryFromPhone("+968 79241856", countries, india).code).toBe("OM");
    expect(getCountryFromPhone("+96879241856", countries, india).code).toBe("OM");
    expect(getCountryFromPhone("+91 9876543210", countries, india).code).toBe("IN");
  });

  test("tells shared dial codes apart when the number allows it", () => {
    expect(getCountryFromPhone("+1 876 5551234", countries, india).code).toBe("JM");
    expect(getCountryFromPhone("+1 416 555 0199", countries, india).code).toBe("CA");
  });

  test("falls back for empty or unprefixed values", () => {
    expect(getCountryFromPhone("", countries, india)).toBe(india);
    expect(getCountryFromPhone("9876543210", countries, india)).toBe(india);
    expect(getCountryFromPhone("+999", countries, india)).toBe(india);
  });
});
