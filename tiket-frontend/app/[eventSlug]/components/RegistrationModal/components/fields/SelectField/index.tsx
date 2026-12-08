import { Controller } from "react-hook-form";
import type { FieldRendererProps } from "../../../types";
import { extractChoices, isMultiSelect } from "../../../functions/formUtils";
import SearchableSelect from "./components/SearchableSelect";
import styles from "./SelectField.module.css";

export default function SelectField({
  field,
  control,
  error,
}: FieldRendererProps) {
  const optionsObj = (
    field.options &&
    typeof field.options === "object" &&
    !Array.isArray(field.options)
      ? field.options
      : null
  ) as {
    min?: number | null;
    max?: number | null;
    allowCustom?: boolean | null;
  } | null;

  const allowCustom = Boolean(optionsObj?.allowCustom);
  const choices = extractChoices(field.options);
  const choicesCount = choices.length;
  const rawMin = optionsObj?.min ?? null;
  const rawMax = optionsObj?.max ?? null;
  // Without custom answers the limits can never exceed the number of choices.
  const cap = (limit: number | null) =>
    limit != null && limit > 0
      ? choicesCount > 0 && !allowCustom
        ? Math.min(limit, choicesCount)
        : limit
      : null;
  const min = cap(rawMin);
  const max = cap(rawMax);
  const isMulti = isMultiSelect(field);

  return (
    <Controller
      name={field.id}
      control={control}
      defaultValue={isMulti ? [] : ""}
      render={({ field: f }) => {
        const values: string[] = isMulti
          ? Array.isArray(f.value)
            ? f.value
            : []
          : typeof f.value === "string" && f.value
            ? [f.value]
            : [];
        let metaText = "";
        if (isMulti) {
          if (min != null && max != null) {
            metaText =
              min === max
                ? `Select exactly ${min} option${min > 1 ? "s" : ""} (${values.length}/${max} selected)`
                : `Select ${min} to ${max} options (${values.length}/${max} selected)`;
          } else if (min != null) {
            metaText = `Select at least ${min} option${min > 1 ? "s" : ""} (${values.length} selected)`;
          } else if (max != null) {
            metaText = `Select up to ${max} option${max > 1 ? "s" : ""} (${values.length}/${max} selected)`;
          } else if (values.length > 0) {
            metaText = `${values.length} option${values.length > 1 ? "s" : ""} selected`;
          }
        }
        return (
          <div className={styles.container}>
            {isMulti && (metaText || values.length > 0) && (
              <div className={styles.metaRow}>
                {metaText ? (
                  <span className={styles.selectionMeta}>{metaText}</span>
                ) : (
                  <span />
                )}
                {values.length > 0 && (
                  <button
                    type="button"
                    className={styles.clearBtn}
                    onClick={() => f.onChange([])}
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
            <SearchableSelect
              id={`field-${field.id}`}
              choices={choices}
              value={values}
              multiple={isMulti}
              allowCustom={allowCustom}
              max={max}
              clearable={!field.isRequired}
              invalid={Boolean(error)}
              onChange={(next) => f.onChange(isMulti ? next : (next[0] ?? ""))}
            />
          </div>
        );
      }}
    />
  );
}