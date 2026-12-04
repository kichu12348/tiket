import type { FormField } from "@/types/form";
import type { RegistrationUser } from "../types";

export interface AttendeeDetails {
  name: string;
  email: string;
  phone: string;
}

function readAnswer(
  fields: FormField[],
  values: Record<string, unknown>,
  matches: (name: string, fieldType: string) => boolean,
): string {
  for (const field of fields) {
    if (!matches(field.name.toLowerCase(), field.fieldType)) continue;
    const value = values[field.id];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/** Extracts the attendee's name, email and phone from the form answers. */
export function getAttendeeDetails(
  fields: FormField[],
  values: Record<string, unknown>,
  user: RegistrationUser | null,
): AttendeeDetails {
  return {
    name: readAnswer(fields, values, (name) => name === "name") || user?.name || "",
    email:
      readAnswer(
        fields,
        values,
        (name, type) => name === "email" || type === "email",
      ) ||
      user?.email ||
      "",
    phone:
      readAnswer(
        fields,
        values,
        (name, type) => name === "phone" || type === "phone",
      ) ||
      user?.phone ||
      "",
  };
}

/** Builds the default form values that prefill a signed-in user's details. */
export function getPrefillValues(
  fields: FormField[],
  user: RegistrationUser | null,
): Record<string, string> {
  const defaults: Record<string, string> = {};
  for (const field of fields) {
    if (field.name === "email" || field.fieldType === "email") {
      defaults[field.id] = user?.email ?? "";
    } else if (field.name === "name") {
      defaults[field.id] = user?.name ?? "";
    } else if (field.name === "phone" || field.fieldType === "phone") {
      defaults[field.id] = user?.phone ?? "";
    }
  }
  return defaults;
}

/** Converts form values into the answer map the field-condition helpers read. */
export function toAnswerMap(
  values: Record<string, unknown> | undefined,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const [key, value] of Object.entries(values ?? {})) {
    if (value === undefined || value === null) continue;
    map.set(
      key,
      Array.isArray(value) ? JSON.stringify(value) : String(value).trim(),
    );
  }
  return map;
}
