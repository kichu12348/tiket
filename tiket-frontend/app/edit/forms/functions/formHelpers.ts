import { getDateTimeMode } from "@/types/form";
import type {
  DateTimeMode,
  FormField,
  FormFieldOptions,
  FieldType,
} from "@/types/form";
import type { LocalField, StandardField } from "../types";

export const STANDARD_PAGE1_CUSTOM_SORT_OFFSET = 3;

export const RESERVED_STANDARD_FIELD_NAMES = new Set([
  "name",
  "email",
  "phone",
]);

export const CHOICE_BASED_FIELD_TYPES: FieldType[] = [
  "single_select",
  "multi_select",
];

export const MULTI_CHOICE_FIELD_TYPES: FieldType[] = ["multi_select"];

/**
 * Generates a unique custom field `name` key that never collides with reserved
 * Page 1 standard keys (`name`, `email`, `phone`) or existing field names.
 */
export function generateCustomFieldName(
  label: string,
  existingNames?: Set<string>,
): string {
  const normalized =
    label.trim().toLowerCase().replace(/\s+/g, "_") || "question";
  const base = RESERVED_STANDARD_FIELD_NAMES.has(normalized)
    ? `custom_${normalized}`
    : normalized;

  if (!existingNames || !existingNames.has(base)) {
    return base;
  }

  let suffix = 2;
  while (existingNames.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

/**
 * Computes the next `sortOrder` for a new custom field on `page`, reserving
 * slots `0..2` on Page 1 for `name`, `email`, and `phone`.
 */
export function getNextCustomSortOrder(
  customFields: LocalField[],
  page: number,
): number {
  const minSort = page === 1 ? STANDARD_PAGE1_CUSTOM_SORT_OFFSET : 0;
  const maxSort = customFields
    .filter((f) => f.page === page)
    .reduce((max, f) => Math.max(max, f.sortOrder), minSort - 1);
  return maxSort + 1;
}

export function isChoiceField(type: FieldType): boolean {
  return CHOICE_BASED_FIELD_TYPES.includes(type);
}

export function isMultiChoiceField(type: FieldType): boolean {
  return MULTI_CHOICE_FIELD_TYPES.includes(type);
}

export function buildOptionsPayload(
  fieldType: FieldType,
  options: string[] | null,
  minOptions?: number | null,
  maxOptions?: number | null,
  allowCustom?: boolean | null,
  isMulti?: boolean | null,
  dateTimeMode?: DateTimeMode | null,
): FormFieldOptions {
  if (fieldType === "datetime") {
    return dateTimeMode === "date" || dateTimeMode === "time"
      ? { dateTimeMode }
      : null;
  }
  if (!isChoiceField(fieldType) || !options) {
    return null;
  }

  const validChoices = options.map((opt) => opt.trim()).filter(Boolean);

  if (validChoices.length === 0) {
    return null;
  }

  const hasMin = typeof minOptions === "number";
  const hasMax = typeof maxOptions === "number";
  const hasCustom = Boolean(allowCustom);
  const hasMulti = typeof isMulti === "boolean";

  if (hasMin || hasMax || hasCustom || hasMulti) {
    const payload: {
      choices: string[];
      min?: number | null;
      max?: number | null;
      allowCustom?: boolean | null;
      isMulti?: boolean | null;
    } = {
      choices: validChoices,
      min: hasMin ? minOptions : null,
      max: hasMax ? maxOptions : null,
      allowCustom: hasCustom,
    };
    if (hasMulti) {
      payload.isMulti = isMulti;
    }
    return payload;
  }

  return validChoices;
}

export function serverToLocal(field: FormField): LocalField {
  let parsedOptions: string[] | null = null;
  let minOptions: number | null = null;
  let maxOptions: number | null = null;
  let allowCustom = false;
  let isMulti = field.fieldType === "multi_select";

  if (field.options) {
    if (Array.isArray(field.options)) {
      parsedOptions = field.options;
      isMulti = field.fieldType === "multi_select";
    } else if (typeof field.options === "object") {
      const optObj = field.options;
      parsedOptions = Array.isArray(optObj.choices) ? optObj.choices : [];
      minOptions = typeof optObj.min === "number" ? optObj.min : null;
      maxOptions = typeof optObj.max === "number" ? optObj.max : null;
      allowCustom = Boolean(optObj.allowCustom);
      isMulti =
        typeof optObj.isMulti === "boolean"
          ? optObj.isMulti
          : field.fieldType === "multi_select";
    }
  }

  return {
    localId: field.id, // Server id as localId
    serverId: field.id,
    name: field.name,
    label: field.label,
    // A multi_select saved as single-answer is the same thing as a Select now.
    fieldType:
      field.fieldType === "multi_select" && !isMulti
        ? "single_select"
        : field.fieldType,
    isRequired: field.isRequired,
    options: parsedOptions,
    allowCustom,
    dateTimeMode:
      field.fieldType === "datetime"
        ? getDateTimeMode(field.options)
        : undefined,
    minOptions,
    maxOptions,
    conditions: field.conditions ?? null,
    sortOrder: field.sortOrder ?? 0,
    page: field.page ?? 1,
  };
}

const RULE_EXCLUDED_FIELD_TYPES = new Set<FieldType>([
  "multi_select",
  "checkbox",
  "datetime",
  "rating",
]);

/**
 * Builds the list of questions a visibility rule can depend on: saved
 * personal-info fields (name, email, phone) followed by custom questions.
 * Standard fields that are Off or not yet saved have no id and are skipped.
 * Multi-select questions are excluded: their answer is a list, so equals /
 * not-equals / is-one-of rules do not map cleanly onto them. Checkbox, Date &
 * Time and Rating questions are excluded because rules cannot sensibly match
 * on them. Number questions stay and get comparison operators.
 */
export function getConditionSourceFields(
  standardFields: StandardField[],
  customFields: LocalField[],
): LocalField[] {
  const personal: LocalField[] = standardFields
    .filter((std) => std.status !== "Off" && Boolean(std.serverId))
    .map((std, index) => ({
      localId: std.serverId as string,
      serverId: std.serverId,
      name: std.name,
      label: std.label,
      fieldType:
        std.name === "email"
          ? "email"
          : std.name === "phone"
            ? "phone"
            : "text",
      isRequired:
        std.name === "name" || std.name === "email"
          ? true
          : std.status === "Required",
      options: null,
      sortOrder: index,
      page: 1,
    }));
  return [
    ...personal,
    ...customFields.filter((f) => !RULE_EXCLUDED_FIELD_TYPES.has(f.fieldType)),
  ];
}

export function localToFormFields(
  customFields: LocalField[],
  standardFields: StandardField[],
  eventId: string,
): FormField[] {
  const result: FormField[] = [];
  const now = new Date().toISOString();

  // Standard fields
  for (const std of standardFields) {
    if (std.status === "Off") continue;
    const isLocked = std.name === "name" || std.name === "email";
    result.push({
      id: std.serverId || crypto.randomUUID(),
      eventId,
      name: std.name,
      label: std.label,
      fieldType:
        std.name === "email"
          ? "email"
          : std.name === "phone"
            ? "phone"
            : "text",
      isRequired: isLocked ? true : std.status === "Required",
      isLocked,
      options: null,
      conditions: null,
      sortOrder: std.name === "name" ? 0 : std.name === "email" ? 1 : 2,
      page: 1,
      createdAt: now,
    });
  }

  // Custom fields
  const pageCustomOffsets = new Map<number, number>();
  for (const f of customFields) {
    const page = Math.max(1, f.page || 1);
    const minOrder = page === 1 ? STANDARD_PAGE1_CUSTOM_SORT_OFFSET : 0;
    const prevMax = pageCustomOffsets.get(page) ?? minOrder - 1;
    const nextOrder =
      f.sortOrder >= minOrder && f.sortOrder > prevMax
        ? f.sortOrder
        : prevMax + 1;
    pageCustomOffsets.set(page, nextOrder);

    result.push({
      id: f.serverId || f.localId,
      eventId,
      name: f.name,
      label: f.label,
      fieldType: f.fieldType,
      isRequired: f.isRequired,
      isLocked: false,
      options: buildOptionsPayload(
        f.fieldType,
        f.options,
        f.minOptions,
        f.maxOptions,
        f.allowCustom,
        undefined,
        f.dateTimeMode,
      ),
      conditions: f.conditions ?? null,
      sortOrder: nextOrder,
      page,
      createdAt: now,
    });
  }

  return result;
}

export function getPagesFromFields(
  fields: LocalField[],
  extraPages: number[] = [1],
): number[] {
  const pageNums = new Set<number>(extraPages);
  fields.forEach((f) => {
    if (typeof f.page === "number" && f.page > 0) {
      pageNums.add(f.page);
    }
  });
  if (pageNums.size === 0) {
    pageNums.add(1);
  }
  return Array.from(pageNums).sort((a, b) => a - b);
}

export function getActivePageFields(
  fields: LocalField[],
  activePage: number,
): LocalField[] {
  return fields
    .filter((f) => f.page === activePage)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}
