import type { Control, FieldError, FieldValues } from "react-hook-form";
import type { FormField } from "@/types/form";

export interface RegistrationUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
}

export interface FieldRendererProps {
  field: FormField;
  control: Control<FieldValues>;
  error?: FieldError | { message?: string };
  timezone?: string;
}

export type RegistrationModalStep = "form" | "otp" | "confirmation";
