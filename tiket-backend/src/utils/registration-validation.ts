import type { FormFieldDefinition, FormFieldType } from "@db/schema";
import { HttpError } from "./errors";
import {
  encodeForConditions,
  isMultiSelectField,
  normalizeResponseValue,
  type ResponseValue,
} from "./response-values";

export const RESERVED_STANDARD_FIELD_NAMES = new Set([
  "name",
  "email",
  "phone",
]);

export const STANDARD_PAGE1_CUSTOM_SORT_OFFSET = 3;
/** Response value stored when a checkbox question is ticked. */
export const CHECKBOX_CHECKED_VALUE = "Yes";

const CHOICE_FIELD_TYPES = new Set<FormFieldType>([
  "single_select",
  "multi_select",
]);

export type DateTimeMode = "both" | "date" | "time";

/**
 * Reads which part of a `datetime` question guests answer. Anything missing
 * or unrecognised means both date and time.
 */
export function getDateTimeMode(
  options: FormFieldDefinition["options"] | undefined,
): DateTimeMode {
  if (options && typeof options === "object" && !Array.isArray(options)) {
    const mode = (options as { dateTimeMode?: unknown }).dateTimeMode;
    if (mode === "date" || mode === "time") return mode;
  }
  return "both";
}

/**
 * Returns the canonical Page 1 rank for standard fields (`name`: 0, `email`: 1, `phone`: 2)
 * or `STANDARD_PAGE1_CUSTOM_SORT_OFFSET` (3) for custom fields.
 */
export function getStandardFieldRank(field: FormFieldDefinition): number {
  if ((field.page ?? 1) > 1) {
    return STANDARD_PAGE1_CUSTOM_SORT_OFFSET;
  }
  const key = field.name.trim().toLowerCase();
  if (key === "name" && (field.isLocked === true || field.isLocked !== false)) {
    return 0;
  }
  if (
    key === "email" &&
    (field.isLocked === true || field.isLocked !== false)
  ) {
    return 1;
  }
  if (key === "phone" && field.fieldType === "phone") {
    return 2;
  }
  return STANDARD_PAGE1_CUSTOM_SORT_OFFSET;
}

/**
 * Returns true for fields that cannot be deleted or unlocked (locked fields, or
 * the sole canonical `name`/`email` field when no separate locked counterpart exists).
 */
export function isProtectedStandardField(
  field: FormFieldDefinition,
  allFields: FormFieldDefinition[],
): boolean {
  if (field.isLocked) {
    return true;
  }
  const key = field.name.trim().toLowerCase();
  if (key !== "name" && key !== "email") {
    return false;
  }
  const hasLockedCounterpart = allFields.some(
    (other) =>
      other.id !== field.id &&
      other.name.trim().toLowerCase() === key &&
      other.isLocked === true,
  );
  return !hasLockedCounterpart;
}

/**
 * Strips `options` for non-choice field types and trims empty strings from choice arrays.
 */
export function sanitizeFieldOptions(
  fieldType: FormFieldType,
  options: FormFieldDefinition["options"] | undefined,
): FormFieldDefinition["options"] {
  if (fieldType === "datetime") {
    const mode = getDateTimeMode(options);
    return mode === "both" ? null : { dateTimeMode: mode };
  }
  if (!CHOICE_FIELD_TYPES.has(fieldType) || !options) {
    return null;
  }
  if (Array.isArray(options)) {
    const cleaned = options.map((opt) => opt.trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned : null;
  }
  if (typeof options === "object") {
    const cleanedChoices = Array.isArray(options.choices)
      ? options.choices.map((opt) => opt.trim()).filter(Boolean)
      : [];
    return {
      ...options,
      choices: cleanedChoices,
    };
  }
  return null;
}

/**
 * Sorts form fields deterministically: by page, with Page 1 standard fields
 * (`name` -> `email` -> `phone`) always preceding custom fields sorted by `sortOrder`.
 */
export function sortFormFields(
  fields: FormFieldDefinition[],
): FormFieldDefinition[] {
  return [...fields].sort((a, b) => {
    const pageDiff = (a.page ?? 1) - (b.page ?? 1);
    if (pageDiff !== 0) return pageDiff;

    const rankDiff = getStandardFieldRank(a) - getStandardFieldRank(b);
    if (rankDiff !== 0) return rankDiff;

    const sortDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (sortDiff !== 0) return sortDiff;

    const timeDiff =
      new Date(a.createdAt || 0).getTime() -
      new Date(b.createdAt || 0).getTime();
    if (timeDiff !== 0) return timeDiff;

    return a.id.localeCompare(b.id);
  });
}

export type VisibilityConditionOperator =
  | "equals"
  | "not_equals"
  | "in"
  | "gt"
  | "gte"
  | "lt"
  | "lte";

/** Operators that compare numerically against a single number. */
const NUMERIC_OPERATORS = new Set<VisibilityConditionOperator>([
  "gt",
  "gte",
  "lt",
  "lte",
]);

export interface VisibilityConditionRule {
  fieldId: string; // Selected via Radix UI Select dropdown (single form question)
  operator?: VisibilityConditionOperator;
  allowedValues: string[]; // Checked via Radix UI Checkbox list or Tag Input
}

export interface VisibilityConditionsConfig {
  match: "all" | "any"; // AND vs OR
  rules: VisibilityConditionRule[];
}

export type VisibilityConditions =
  | VisibilityConditionRule[]
  | VisibilityConditionsConfig;

export interface ConditionRule {
  sourceType: "field" | "ticketType";
  sourceId: string; // fieldId or "ticketTypeId"
  operator: "equals" | "not_equals" | "contains" | "in";
  value: string | string[];
}

export interface ConditionGroup {
  match: "all" | "any"; // AND vs OR
  rules: ConditionRule[];
}

export interface FieldConditionConfig {
  match: "all" | "any"; // AND vs OR
  rules: ConditionRule[];
  thenAction: "show" | "require" | "hide";
  elseAction: "hide" | "optional" | "show";
}

export interface FormResponse {
  fieldId: string;
  /** `string[]` only for an active Multi Select question. */
  responseValue: ResponseValue;
}
export type Field = FormFieldDefinition;

export function evaluateVisibilityConditions(
  conditions: VisibilityConditions | null | undefined,
  answers: Map<string, string>,
): boolean {
  if (!conditions) {
    return true;
  }

  const match: "all" | "any" = Array.isArray(conditions)
    ? "all"
    : (conditions.match ?? "all");

  const rules: VisibilityConditionRule[] = Array.isArray(conditions)
    ? conditions
    : (conditions.rules ?? []);

  if (rules.length === 0) {
    return true;
  }

  const evaluateRule = (rule: VisibilityConditionRule): boolean => {
    if (
      !rule.fieldId ||
      !rule.allowedValues ||
      rule.allowedValues.length === 0
    ) {
      return true;
    }
    const rawAnswer = answers.get(rule.fieldId) ?? "";
    // Option A: Hidden until answered!
    if (!rawAnswer) return false;

    let userAnswers: string[] = [];
    if (rawAnswer.startsWith("[") && rawAnswer.endsWith("]")) {
      try {
        const parsed: unknown = JSON.parse(rawAnswer);
        if (Array.isArray(parsed)) {
          userAnswers = parsed.map(String);
        } else {
          userAnswers = [rawAnswer];
        }
      } catch {
        userAnswers = [rawAnswer];
      }
    } else {
      userAnswers = [rawAnswer];
    }

    const compareEq = (a: string, b: string) =>
      a.trim().toLowerCase() === b.trim().toLowerCase();

    const op =
      rule.operator ?? (rule.allowedValues.length > 1 ? "in" : "equals");

    if (NUMERIC_OPERATORS.has(op)) {
      const answer = Number(rawAnswer);
      const threshold = Number(rule.allowedValues[0]);
      if (!Number.isFinite(answer) || !Number.isFinite(threshold)) return false;
      if (op === "gt") return answer > threshold;
      if (op === "gte") return answer >= threshold;
      if (op === "lt") return answer < threshold;
      return answer <= threshold;
    }

    switch (op) {
      case "not_equals":
        return !userAnswers.some((ua) =>
          rule.allowedValues.some((av) => compareEq(ua, av)),
        );
      case "equals":
      case "in":
      default:
        return userAnswers.some((ua) =>
          rule.allowedValues.some((av) => compareEq(ua, av)),
        );
    }
  };

  if (match === "any") {
    return rules.some(evaluateRule);
  }
  return rules.every(evaluateRule);
}

export function evaluateConditionRule(
  rule: ConditionRule,
  answers: Map<string, string>,
  ticketTypeId?: string,
): boolean {
  let sourceRaw = "";
  if (rule.sourceType === "ticketType") {
    sourceRaw = ticketTypeId ?? "";
  } else {
    sourceRaw = answers.get(rule.sourceId) ?? "";
  }

  let sourceArray: string[] | null = null;
  if (sourceRaw.startsWith("[") && sourceRaw.endsWith("]")) {
    try {
      const parsed: unknown = JSON.parse(sourceRaw);
      if (Array.isArray(parsed) && parsed.every((i) => typeof i === "string")) {
        sourceArray = parsed;
      }
    } catch {
      // not JSON
    }
  }

  const targetValues: string[] = Array.isArray(rule.value)
    ? rule.value.map(String)
    : [String(rule.value ?? "")];

  const compareEq = (a: string, b: string) =>
    a.trim().toLowerCase() === b.trim().toLowerCase();

  switch (rule.operator) {
    case "equals": {
      if (sourceArray !== null) {
        if (Array.isArray(rule.value)) {
          return (
            sourceArray.length === rule.value.length &&
            sourceArray.every((item, idx) =>
              compareEq(item, (rule.value as string[])[idx] ?? ""),
            )
          );
        }
        return targetValues.some((tv) =>
          sourceArray!.some((item) => compareEq(item, tv)),
        );
      }
      return targetValues.some((tv) => compareEq(sourceRaw, tv));
    }
    case "not_equals": {
      if (sourceArray !== null) {
        if (Array.isArray(rule.value)) {
          return !(
            sourceArray.length === rule.value.length &&
            sourceArray.every((item, idx) =>
              compareEq(item, (rule.value as string[])[idx] ?? ""),
            )
          );
        }
        return !targetValues.some((tv) =>
          sourceArray!.some((item) => compareEq(item, tv)),
        );
      }
      return !targetValues.some((tv) => compareEq(sourceRaw, tv));
    }
    case "contains": {
      const targetStr = (
        Array.isArray(rule.value)
          ? rule.value.join(" ")
          : String(rule.value ?? "")
      ).toLowerCase();
      if (sourceArray !== null) {
        return sourceArray.some(
          (item) =>
            item.toLowerCase().includes(targetStr) ||
            targetStr.includes(item.toLowerCase()),
        );
      }
      return sourceRaw.toLowerCase().includes(targetStr);
    }
    case "in": {
      if (sourceArray !== null) {
        return sourceArray.some((item) =>
          targetValues.some((tv) => compareEq(item, tv)),
        );
      }
      return targetValues.some((tv) => compareEq(sourceRaw, tv));
    }
    default:
      return false;
  }
}

export function evaluateConditionGroup(
  group: ConditionGroup,
  answers: Map<string, string>,
  ticketTypeId?: string,
): boolean {
  if (!group || !group.rules || group.rules.length === 0) {
    return true;
  }
  if (group.match === "any") {
    return group.rules.some((rule) =>
      evaluateConditionRule(rule, answers, ticketTypeId),
    );
  }
  return group.rules.every((rule) =>
    evaluateConditionRule(rule, answers, ticketTypeId),
  );
}

export function getFieldAction(
  field: Field,
  answers: Map<string, string>,
  ticketTypeId?: string,
): "show" | "require" | "hide" | "optional" {
  const fieldAny = field as unknown as {
    conditions?: VisibilityConditions | FieldConditionConfig | null;
  };
  const rawConditions =
    fieldAny.conditions ||
    (field.options &&
    typeof field.options === "object" &&
    !Array.isArray(field.options) &&
    "conditions" in field.options
      ? (
          field.options as {
            conditions?: VisibilityConditions | FieldConditionConfig;
          }
        ).conditions
      : null);

  if (!rawConditions) {
    return field.isRequired ? "require" : "optional";
  }

  // VisibilityConditions (array or { match, rules })
  if (
    Array.isArray(rawConditions) ||
    ("rules" in rawConditions &&
      Array.isArray(rawConditions.rules) &&
      !("thenAction" in rawConditions))
  ) {
    const isVisible = evaluateVisibilityConditions(
      rawConditions as VisibilityConditions,
      answers,
    );
    if (!isVisible) return "hide";
    return field.isRequired ? "require" : "show";
  }

  // Backward-compatibility with legacy FieldConditionConfig object
  if ("rules" in rawConditions && "thenAction" in rawConditions) {
    const legacyConfig = rawConditions as FieldConditionConfig;
    if (legacyConfig.rules.length === 0) {
      return field.isRequired ? "require" : "optional";
    }
    const isMatch = evaluateConditionGroup(legacyConfig, answers, ticketTypeId);
    return isMatch ? legacyConfig.thenAction : legacyConfig.elseAction;
  }

  return field.isRequired ? "require" : "optional";
}

const MAX_CUSTOM_ANSWER_LENGTH = 255;

function isValidCustomAnswer(value: string) {
  return value.trim().length > 0 && value.length <= MAX_CUSTOM_ANSWER_LENGTH;
}

/**
 * Checks every response belongs to the form, appears once and has the right
 * shape for its question, and returns them normalized: a Multi Select answer
 * as `string[]`, any other answer as a trimmed string. Empty list answers are
 * dropped. Applies no business rules (required, choices, min/max).
 */
export function normalizeFormResponses(
  fields: Field[],
  responses: FormResponse[] = [],
): FormResponse[] {
  const known = new Map(fields.map((field) => [field.id, field]));
  const seen = new Set<string>();
  const normalized: FormResponse[] = [];
  for (const response of responses) {
    const field = known.get(response.fieldId);
    if (!field)
      throw new HttpError(400, "A form field does not belong to this event.");
    if (seen.has(response.fieldId))
      throw new HttpError(400, "Duplicate form answers are not allowed.");
    seen.add(response.fieldId);
    const responseValue = normalizeResponseValue(field, response.responseValue);
    if (Array.isArray(responseValue) && responseValue.length === 0) continue;
    normalized.push({ fieldId: response.fieldId, responseValue });
  }
  return normalized;
}

/**
 * Validates the answers against the form. Returns the normalized responses
 * (see `normalizeFormResponses`) so callers store what was validated.
 */
export function validateFormResponses(
  fields: Field[],
  responses: FormResponse[] = [],
  ticketTypeId?: string,
): FormResponse[] {
  const normalized = normalizeFormResponses(fields, responses);
  const answers = new Map<string, string>();
  const lists = new Map<string, string[]>();
  for (const response of normalized) {
    answers.set(response.fieldId, encodeForConditions(response.responseValue));
    if (Array.isArray(response.responseValue)) {
      lists.set(response.fieldId, response.responseValue);
    }
  }

  for (const field of fields) {
    const action = getFieldAction(field, answers, ticketTypeId);

    if (action === "hide") {
      // Hidden fields are stripped and ignored; no validation required
      answers.delete(field.id);
      continue;
    }

    const value = answers.get(field.id) ?? "";
    const options = field.options;
    const multiple = isMultiSelectField(field);
    const selected: string[] = multiple ? (lists.get(field.id) ?? []) : [];

    const isDynamicallyRequired =
      action === "require" || (action === "show" && field.isRequired);

    if (
      isDynamicallyRequired &&
      (!value || (multiple && selected.length === 0))
    ) {
      throw new HttpError(400, `${field.label} is required.`);
    }

    if (!value || (multiple && selected.length === 0)) continue;
    const invalid = () => {
      throw new HttpError(400, `Invalid answer for ${field.label}.`);
    };
    if (
      field.fieldType === "email" &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    )
      invalid();
    if (field.fieldType === "phone" && !/^\+?[\d\s\-()]{7,20}$/.test(value))
      invalid();
    if (
      field.fieldType === "number" &&
      (!value.trim() || !Number.isFinite(Number(value)))
    )
      invalid();
    if (
      field.fieldType === "rating" &&
      (!Number.isInteger(Number(value)) ||
        Number(value) < 1 ||
        Number(value) > 5)
    )
      invalid();
    if (field.fieldType === "checkbox" && value !== CHECKBOX_CHECKED_VALUE) {
      invalid();
    }
    if (field.fieldType === "url") {
      try {
        if (!["http:", "https:"].includes(new URL(value).protocol)) invalid();
      } catch {
        invalid();
      }
    }
    if (field.fieldType === "datetime") {
      const mode = getDateTimeMode(options);
      if (mode === "time") {
        if (!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)) invalid();
      } else if (Number.isNaN(Date.parse(value))) {
        invalid();
      }
    }
    const choices: string[] = Array.isArray(options)
      ? options.filter((item): item is string => typeof item === "string")
      : options &&
          typeof options === "object" &&
          "choices" in options &&
          Array.isArray(options.choices)
        ? options.choices.filter(
            (item): item is string => typeof item === "string",
          )
        : [];
    // Select and Multi Select questions can opt in to guest-written answers.
    const allowCustom =
      (field.fieldType === "single_select" ||
        field.fieldType === "multi_select") &&
      Boolean(
        options &&
        typeof options === "object" &&
        !Array.isArray(options) &&
        (options as { allowCustom?: boolean }).allowCustom,
      );

    if (multiple) {
      if (new Set(selected).size !== selected.length) invalid();
      if (
        selected.some(
          (item) =>
            !choices.includes(item) &&
            !(allowCustom && isValidCustomAnswer(item)),
        )
      ) {
        invalid();
      }
      if (options && !Array.isArray(options) && typeof options === "object") {
        if (
          "min" in options &&
          typeof options.min === "number" &&
          selected.length < options.min
        )
          invalid();
        if (
          "max" in options &&
          typeof options.max === "number" &&
          selected.length > options.max
        )
          invalid();
      }
    } else if (
      field.fieldType === "single_select" ||
      (field.fieldType === "multi_select" && !multiple)
    ) {
      if (
        !choices.includes(value) &&
        !(allowCustom && isValidCustomAnswer(value))
      ) {
        invalid();
      }
    }
  }
  return normalized;
}
