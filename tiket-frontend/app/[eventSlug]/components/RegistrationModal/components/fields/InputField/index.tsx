import { Controller } from "react-hook-form";
import { Input } from "@/components/ui/input";
import type { FieldType } from "@/types/form";
import type { FieldRendererProps } from "../../../types";
import styles from "./InputField.module.css";

const INPUT_TYPE_MAP: Partial<Record<FieldType, string>> = {
  email: "email",
  phone: "tel",
  number: "number",
  url: "url",
};

export default function InputField({
  field,
  control,
  error,
}: FieldRendererProps) {
  const isLongText = field.fieldType === "long_text";
  const inputType = INPUT_TYPE_MAP[field.fieldType] ?? "text";

  if (isLongText) {
    return (
      <Controller
        name={field.id}
        control={control}
        defaultValue=""
        render={({ field: f }) => (
          <textarea
            {...f}
            id={`field-${field.id}`}
            placeholder={`Enter ${field.label.toLowerCase()}…`}
            className={`${styles.textarea} scrollbar ${error ? styles.inputError : ""}`}
            rows={4}
          />
        )}
      />
    );
  }

  const placeholder =
    field.fieldType === "url"
      ? "https://example.com"
      : `Enter ${field.label.toLowerCase()}…`;

  return (
    <Controller
      name={field.id}
      control={control}
      defaultValue=""
      render={({ field: f }) => (
        <Input
          {...f}
          id={`field-${field.id}`}
          type={inputType}
          step={field.fieldType === "number" ? "any" : undefined}
          placeholder={placeholder}
          className={`${styles.input} ${error ? styles.inputError : ""}`}
          autoComplete="off"
          aria-invalid={!!error}
        />
      )}
    />
  );
}
