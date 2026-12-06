import { NUMERIC_OPERATORS } from "@/types/form";
import type {
  FieldType,
  VisibilityConditionOperator,
  VisibilityConditionRule,
  VisibilityConditions,
} from "@/types/form";

export function extractChoices(options: unknown): string[] {
  if (!options) return [];
  if (Array.isArray(options)) {
    return options.filter((item): item is string => typeof item === "string");
  }
  if (typeof options === "string") {
    return options
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (
    typeof options === "object" &&
    "choices" in options &&
    Array.isArray((options as { choices?: unknown }).choices)
  ) {
    return (options as { choices: unknown[] }).choices.filter(
      (item): item is string => typeof item === "string",
    );
  }
  return [];
}

export function parseConditions(
  conditions: VisibilityConditions | null | undefined,
): { match: "all" | "any"; rules: VisibilityConditionRule[] } {
  const match: "all" | "any" = !conditions
    ? "all"
    : Array.isArray(conditions)
      ? "all"
      : (conditions.match ?? "all");

  const rules: VisibilityConditionRule[] = !conditions
    ? []
    : Array.isArray(conditions)
      ? conditions
      : (conditions.rules ?? []);

  return { match, rules };
}

export interface OperatorOption {
  value: VisibilityConditionOperator;
  label: string;
}

const TEXT_OPERATORS: OperatorOption[] = [
  { value: "equals", label: "Equals" },
  { value: "not_equals", label: "Does not equal" },
  { value: "in", label: "Is one of" },
];

const NUMBER_OPERATORS: OperatorOption[] = [
  { value: "equals", label: "Equals" },
  { value: "not_equals", label: "Does not equal" },
  { value: "gt", label: "Greater than" },
  { value: "gte", label: "Greater than or equal to" },
  { value: "lt", label: "Less than" },
  { value: "lte", label: "Less than or equal to" },
];

/** Operators a rule may use for a question of the given type. */
export function getOperatorOptions(
  fieldType: FieldType | undefined,
): OperatorOption[] {
  return fieldType === "number" ? NUMBER_OPERATORS : TEXT_OPERATORS;
}

export function isNumericOperator(
  operator: VisibilityConditionOperator,
): boolean {
  return NUMERIC_OPERATORS.includes(operator);
}

/** Keeps the operator if the question type supports it, otherwise resets to "equals". */
export function coerceOperator(
  operator: VisibilityConditionOperator | undefined,
  fieldType: FieldType | undefined,
): VisibilityConditionOperator {
  const current = operator ?? "equals";
  return getOperatorOptions(fieldType).some((o) => o.value === current)
    ? current
    : "equals";
}
