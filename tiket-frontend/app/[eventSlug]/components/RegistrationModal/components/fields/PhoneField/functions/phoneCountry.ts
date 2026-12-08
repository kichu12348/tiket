import { parsePhoneNumberFromString } from "libphonenumber-js/max";

interface DialCountry {
  code: string;
  dial_code?: string;
}

/**
 * The dial code a number is built with. Some countries list several codes
 * ("+1 809, +1 829") or a spaced one ("+1 876"); the first one, without
 * spaces, is used.
 */
export function getPrimaryDialCode(country: DialCountry): string {
  return (country.dial_code ?? "").split(",")[0]?.replace(/\s/g, "") ?? "";
}

/**
 * Finds the country a full number such as "+968 79241856" belongs to, so the
 * picker can be restored from the stored value. Falls back to the longest
 * matching dial code, then to `fallback`.
 */
export function getCountryFromPhone<T extends DialCountry>(
  value: string,
  countries: readonly T[],
  fallback: T,
): T {
  const text = value.trim();
  if (!text.startsWith("+")) return fallback;
  const parsedCode = parsePhoneNumberFromString(text)?.country;
  if (parsedCode) {
    const match = countries.find((country) => country.code === parsedCode);
    if (match) return match;
  }
  const compact = text.replace(/\s/g, "");
  let best: T | null = null;
  for (const country of countries) {
    const dial = getPrimaryDialCode(country);
    if (!dial || !compact.startsWith(dial)) continue;
    if (!best || dial.length > getPrimaryDialCode(best).length) best = country;
  }
  return best ?? fallback;
}
