import type { FormFieldDefinition } from "@db/schema";
import { HttpError } from "./errors";

/**
 * A stored or submitted answer. Only an active Multi Select question answers
 * with `string[]`; every other question type answers with a plain string.
 */
export type ResponseValue = string | string[];

type FieldShape = Pick<FormFieldDefinition, "fieldType" | "options">;

/** True for a Multi Select question that was not saved with `isMulti: false`. */
export function isMultiSelectField(field: FieldShape): boolean {
  if (field.fieldType !== "multi_select") return false;
  const options = field.options;
  const isMulti =
    options && typeof options === "object" && !Array.isArray(options)
      ? options.isMulti
      : undefined;
  return isMulti !== false;
}

function trimItems(items: readonly string[]): string[] {
  return items.map((item) => item.trim());
}

function cleanItems(items: readonly string[]): string[] {
  return trimItems(items).filter((item) => item.length > 0);
}

/**
 * Parses the older encodings of a Multi Select answer: a JSON array of
 * strings, otherwise comma-separated values. Trims and drops empty items.
 */
export function parseLegacyList(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) return [];
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (
      Array.isArray(parsed) &&
      parsed.every((item) => typeof item === "string")
    ) {
      // Blank items are kept so validation rejects them, as it always has.
      return trimItems(parsed);
    }
  } catch {
    // Not JSON: fall through to the comma-separated form.
  }
  return cleanItems(trimmed.split(","));
}

/**
 * Write path. Multi Select answers become `string[]` (from an array, a JSON
 * array string or a comma-separated string). Other answers become a trimmed
 * string, and an array for them is rejected.
 */
export function normalizeResponseValue(
  field: FormFieldDefinition,
  value: ResponseValue,
): ResponseValue {
  if (isMultiSelectField(field)) {
    return Array.isArray(value) ? trimItems(value) : parseLegacyList(value);
  }
  if (Array.isArray(value)) {
    throw new HttpError(400, `Invalid answer for ${field.label}.`);
  }
  return value.trim();
}

/**
 * Read path. Never throws. Returns `string[]` for an active Multi Select and
 * a string for every other question, whatever shape was stored.
 */
export function coerceStoredValue(
  field: FieldShape | undefined,
  raw: ResponseValue | null | undefined,
): ResponseValue {
  const multiple = field !== undefined && isMultiSelectField(field);
  if (raw === null || raw === undefined) return multiple ? [] : "";
  if (multiple) {
    return Array.isArray(raw) ? cleanItems(raw) : parseLegacyList(raw);
  }
  return Array.isArray(raw) ? raw.join(", ") : raw;
}

/** Text contexts such as email variables and the pass page. Joins with ", ". */
export function formatResponseValue(
  value: ResponseValue | null | undefined,
): string {
  if (value === null || value === undefined) return "";
  return Array.isArray(value) ? value.join(", ") : value;
}

/**
 * Internal answers map used by the visibility evaluators, which read a list
 * answer from its JSON string. Never stored.
 */
export function encodeForConditions(value: ResponseValue): string {
  return Array.isArray(value) ? JSON.stringify(value) : value;
}

/** Splits an answer into the individual values counted by event insights. */
export function unpackValues(
  raw: ResponseValue | null | undefined,
  fieldType: string,
): string[] {
  if (raw === null || raw === undefined) return [];
  if (Array.isArray(raw)) return cleanItems(raw);
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (
    fieldType === "multi_select" ||
    fieldType === "checkbox" ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  ) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item) => String(item).trim())
          .filter((item) => item.length > 0);
      }
    } catch {
      if (trimmed.includes(",")) {
        return cleanItems(trimmed.split(","));
      }
    }
  }
  return [trimmed];
}
