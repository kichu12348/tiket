import { z } from "zod";
import { parseMinorUnits, formatMoney } from "@/lib/money";

export const bankAccountSchema = z
  .object({
    accountHolderName: z
      .string()
      .trim()
      .min(2, "Account holder name is required")
      .max(120),
    phone: z
      .string()
      .trim()
      .regex(
        /^[6-9]\d{9}$/,
        "Enter a valid 10-digit Indian mobile number (required for verification)",
      ),
    bankName: z
      .string()
      .trim()
      .min(2, "Bank name is required")
      .max(100),
    accountType: z.enum(["current", "saving"]).default("current"),
    accountNumber: z
      .string()
      .trim()
      .regex(/^\d{9,18}$/, "Account number must be 9 to 18 digits"),
    confirmAccountNumber: z.string().trim(),
    ifscCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        /^[A-Z]{4}0[A-Z0-9]{6}$/,
        "Enter a valid 11-character IFSC code (e.g. HDFC0001234)",
      ),
    upiId: z
      .string()
      .trim()
      .max(100, "UPI ID must be 100 characters or fewer")
      .refine(
        (val) => !val || /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(val),
        "Enter a valid UPI ID (e.g. name@bank)",
      )
      .optional()
      .or(z.literal("")),
  })
  .refine((data) => data.accountNumber === data.confirmAccountNumber, {
    message: "Account numbers do not match",
    path: ["confirmAccountNumber"],
  });

export type BankAccountFormValues = z.infer<typeof bankAccountSchema>;

export function parseRupeesToPaise(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    return parseMinorUnits(trimmed);
  } catch {
    return null;
  }
}

export function createWithdrawalSchema(availableToWithdrawPaise: number) {
  return z.object({
    amountPaise: z
      .number()
      .int("Amount must be a whole number in paise")
      .positive("Withdrawal amount must be greater than ₹0")
      .max(
        availableToWithdrawPaise,
        `Withdrawal cannot exceed available balance of ${formatMoney(availableToWithdrawPaise)}`,
      ),
    notes: z
      .string()
      .trim()
      .max(500, "Notes must be 500 characters or fewer")
      .optional(),
  });
}

export interface WithdrawalValidationResult {
  success: boolean;
  amountPaise?: number;
  notes?: string;
  errors: {
    amount?: string;
    notes?: string;
  };
}

export function validateWithdrawalInput(
  amountRupees: string,
  availableToWithdrawPaise: number,
  notes?: string,
): WithdrawalValidationResult {
  const amountPaise = parseRupeesToPaise(amountRupees);
  if (amountPaise === null || amountPaise <= 0) {
    return {
      success: false,
      errors: { amount: "Enter a valid positive amount (up to 2 decimals)" },
    };
  }

  const parsed = createWithdrawalSchema(availableToWithdrawPaise).safeParse({
    amountPaise,
    notes,
  });
  if (!parsed.success) {
    const errors: { amount?: string; notes?: string } = {};
    for (const err of parsed.error.errors) {
      if (err.path[0] === "amountPaise" && !errors.amount) {
        errors.amount = err.message;
      } else if (err.path[0] === "notes" && !errors.notes) {
        errors.notes = err.message;
      }
    }
    return { success: false, errors };
  }

  return {
    success: true,
    amountPaise: parsed.data.amountPaise,
    notes: parsed.data.notes || undefined,
    errors: {},
  };
}

export function createManualRefundSchema(remainingRefundablePaise: number) {
  return z.object({
    amountPaise: z
      .number()
      .int("Amount must be a whole number in paise")
      .positive("Refund amount must be greater than ₹0")
      .max(
        remainingRefundablePaise,
        `Refund cannot exceed remaining refundable balance of ${formatMoney(remainingRefundablePaise)}`,
      ),
    reason: z
      .string()
      .trim()
      .min(1, "Refund reason is required")
      .max(500, "Reason must be 500 characters or fewer"),
  });
}

export interface ManualRefundValidationResult {
  success: boolean;
  amountPaise?: number;
  reason?: string;
  errors: {
    amount?: string;
    reason?: string;
  };
}

export function validateManualRefundInput(
  amountRupees: string,
  remainingRefundablePaise: number,
  reason: string,
): ManualRefundValidationResult {
  const amountPaise = parseRupeesToPaise(amountRupees);
  if (amountPaise === null || amountPaise <= 0) {
    return {
      success: false,
      errors: { amount: "Enter a valid positive amount (up to 2 decimals)" },
    };
  }

  const parsed = createManualRefundSchema(remainingRefundablePaise).safeParse({
    amountPaise,
    reason,
  });
  if (!parsed.success) {
    const errors: { amount?: string; reason?: string } = {};
    for (const err of parsed.error.errors) {
      if (err.path[0] === "amountPaise" && !errors.amount) {
        errors.amount = err.message;
      } else if (err.path[0] === "reason" && !errors.reason) {
        errors.reason = err.message;
      }
    }
    return { success: false, errors };
  }

  return {
    success: true,
    amountPaise: parsed.data.amountPaise,
    reason: parsed.data.reason,
    errors: {},
  };
}
