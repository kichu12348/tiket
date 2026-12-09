import type {
  ReceiptRefundStatus,
  RegistrationPaymentStatus,
} from "@/types/registration";
import type { ChipTone } from "../../StatusChip";

interface LabelledTone {
  label: string;
  tone: ChipTone;
}

const PAYMENT_LABELS: Record<RegistrationPaymentStatus, LabelledTone> = {
  pending: { label: "Payment pending", tone: "warning" },
  success: { label: "Paid", tone: "success" },
  failed: { label: "Payment failed", tone: "danger" },
  refunded: { label: "Refunded", tone: "neutral" },
  partially_refunded: { label: "Partially refunded", tone: "info" },
};

const REFUND_LABELS: Record<ReceiptRefundStatus, LabelledTone> = {
  requested: { label: "Processing", tone: "warning" },
  processing: { label: "Processing", tone: "warning" },
  uncertain: { label: "Processing", tone: "warning" },
  processed: { label: "Refunded", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
};

export function getPaymentLabel(status: RegistrationPaymentStatus): LabelledTone {
  return PAYMENT_LABELS[status];
}

export function getRefundLabel(status: ReceiptRefundStatus): LabelledTone {
  return REFUND_LABELS[status];
}

/** "razorpay" -> "Razorpay". */
export function formatProvider(provider: string): string {
  return provider.charAt(0).toUpperCase() + provider.slice(1);
}
