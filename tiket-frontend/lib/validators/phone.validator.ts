import {
  parsePhoneNumberFromString,
  validatePhoneNumberLength,
} from "libphonenumber-js/max";

const INVALID_PHONE_MESSAGE = "Enter a valid phone number";

/**
 * Validates an international phone number such as "+968 79241856".
 * Returns a user-facing message, or null when the number is valid or empty.
 */
export function getPhoneError(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  switch (validatePhoneNumberLength(text)) {
    case "TOO_SHORT":
      return "Phone number is too short";
    case "TOO_LONG":
      return "Phone number is too long";
    case "INVALID_COUNTRY":
      return "Enter a valid phone number with its country code";
    case "INVALID_LENGTH":
    case "NOT_A_NUMBER":
      return INVALID_PHONE_MESSAGE;
    default:
      return parsePhoneNumberFromString(text)?.isValid()
        ? null
        : INVALID_PHONE_MESSAGE;
  }
}
