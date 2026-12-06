import { Controller } from "react-hook-form";
import { Checkbox } from "@/components/ui/checkbox";
import { CHECKBOX_CHECKED_VALUE } from "@/types/form";
import type { FieldRendererProps } from "../../../types";
import styles from "./CheckboxField.module.css";

/**
 * A single checkbox with the question text beside it. The response is
 * CHECKBOX_CHECKED_VALUE when ticked and an empty string otherwise.
 */
export default function CheckboxField({
  field,
  control,
  error,
}: FieldRendererProps) {
  const inputId = `field-${field.id}`;

  return (
    <Controller
      name={field.id}
      control={control}
      defaultValue=""
      render={({ field: f }) => {
        const isChecked = f.value === CHECKBOX_CHECKED_VALUE;
        return (
          <label
            htmlFor={inputId}
            className={`${styles.item} ${isChecked ? styles.itemActive : ""} ${
              error ? styles.itemError : ""
            }`}
          >
            <Checkbox
              id={inputId}
              checked={isChecked}
              onCheckedChange={(checked) =>
                f.onChange(checked === true ? CHECKBOX_CHECKED_VALUE : "")
              }
              className={styles.checkbox}
              aria-invalid={!!error}
            />
            <span className={styles.text}>
              {field.label}
              {field.isRequired && <span className={styles.required}>*</span>}
            </span>
          </label>
        );
      }}
    />
  );
}
