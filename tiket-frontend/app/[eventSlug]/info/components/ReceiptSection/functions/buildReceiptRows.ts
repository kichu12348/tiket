import type { ReceiptLineItem } from "@/types/registration";

export interface ReceiptRow {
  key: string;
  label: string;
  amountPaise: number;
  /** Rendered with a minus sign (discounts). */
  isDeduction: boolean;
}

/** The rows shown for one line item. Zero amounts are left out. */
export function buildReceiptRows(item: ReceiptLineItem): ReceiptRow[] {
  const rows: ReceiptRow[] = [
    { key: "price", label: "Ticket price", amountPaise: item.unitPricePaise, isDeduction: false },
    { key: "discount", label: "Discount", amountPaise: item.discountPaise, isDeduction: true },
    { key: "tax", label: "GST", amountPaise: item.taxPaise, isDeduction: false },
    { key: "platformFee", label: "Platform fee", amountPaise: item.platformFeePaise, isDeduction: false },
    { key: "feeTax", label: "GST on platform fee", amountPaise: item.feeTaxPaise, isDeduction: false },
    { key: "gatewayFee", label: "Payment processing fee", amountPaise: item.gatewayFeePaise, isDeduction: false },
  ];
  return rows.filter((row) => row.amountPaise !== 0);
}
