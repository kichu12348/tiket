export type FieldType =
  | "text"
  | "long_text"
  | "email"
  | "phone"
  | "number"
  | "single_select"
  | "multi_select"
  | "datetime"
  | "rating"
  | "url"
  | "checkbox";

export interface FieldTypeOption {
  label: string;
  value: FieldType;
}

export const FIELD_TYPES: FieldTypeOption[] = [
  { label: "Text", value: "text" },
  { label: "Long Text", value: "long_text" },
  { label: "Email", value: "email" },
  { label: "Phone", value: "phone" },
  { label: "Number", value: "number" },
  { label: "Select", value: "single_select" },
  { label: "Multi Select", value: "multi_select" },
  { label: "Date & Time", value: "datetime" },
  { label: "Rating", value: "rating" },
  { label: "URL", value: "url" },
  { label: "Checkbox", value: "checkbox" },
];

/** Value stored as the response when a checkbox question is ticked. */
export const CHECKBOX_CHECKED_VALUE = "Yes";

/** Which part of a Date & Time question guests answer. */
export type DateTimeMode = "both" | "date" | "time";

export const DATE_TIME_MODES: { label: string; value: DateTimeMode }[] = [
  { label: "Date and time", value: "both" },
  { label: "Date only", value: "date" },
  { label: "Time only", value: "time" },
];

export type FormFieldOptions =
  | string[]
  | {
      choices?: string[];
      min?: number | null;
      max?: number | null;
      allowCustom?: boolean | null;
      isMulti?: boolean | null;
      dateTimeMode?: DateTimeMode | null;
    }
  | null;

export type VisibilityConditionOperator =
  | "equals"
  | "not_equals"
  | "in"
  | "gt"
  | "gte"
  | "lt"
  | "lte";

/** Operators that compare numerically against a single number. */
export const NUMERIC_OPERATORS: readonly VisibilityConditionOperator[] = [
  "gt",
  "gte",
  "lt",
  "lte",
];

export interface VisibilityConditionRule {
  fieldId: string; // Selected via Radix UI Select dropdown (single form question)
  operator?: VisibilityConditionOperator;
  allowedValues: string[]; // Values matched by the operator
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

export interface FormField {
  id: string;
  eventId: string;
  name: string;
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  isLocked?: boolean;
  options: FormFieldOptions;
  conditions?: VisibilityConditions | FieldConditionConfig | null;
  sortOrder: number;
  page: number;
  createdAt: string;
}

export interface CreateFormFieldPayload {
  name: string;
  label: string;
  fieldType: FieldType;
  isRequired?: boolean;
  isLocked?: boolean;
  options?: FormFieldOptions;
  conditions?: VisibilityConditions | FieldConditionConfig | null;
  sortOrder?: number;
  page?: number;
}

export type UpdateFormFieldPayload = Partial<CreateFormFieldPayload>;

/** Reads the Date & Time mode from a question's options; defaults to both. */
export function getDateTimeMode(
  options: FormFieldOptions | undefined,
): DateTimeMode {
  if (options && typeof options === "object" && !Array.isArray(options)) {
    const mode = options.dateTimeMode;
    if (mode === "date" || mode === "time") return mode;
  }
  return "both";
}
