export type RegistrationStatus =
  | "confirmed"
  | "pending_approval"
  | "declined"
  | "cancelled"
  | "refund_pending";

export type RegistrationTicketStatus =
  | "pending"
  | "pending_approval"
  | "active"
  | "used"
  | "refunded"
  | "cancelled"
  | "transferred";

export type RegistrationPaymentStatus =
  | "pending"
  | "success"
  | "failed"
  | "refunded"
  | "partially_refunded";

export type RegistrationRefundRequestStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "processed";

export type ReceiptRefundStatus =
  | "requested"
  | "processing"
  | "uncertain"
  | "processed"
  | "failed";

export interface RegistrationLocationDetails {
  name: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  link: string | null;
  placeId: string | null;
  lat: number | null;
  lng: number | null;
}

export interface RegistrationLocation {
  type: "online" | "offline" | "hybrid";
  details: RegistrationLocationDetails | null;
}

export interface RegistrationAnswer {
  fieldId: string;
  label: string;
  value: string;
}

export interface RegistrationTicket {
  id: string;
  orderId: string;
  ticketTypeName: string;
  code: string;
  holderName: string;
  status: RegistrationTicketStatus;
  checkedInAt: string | null;
  pendingTransferTo: string | null;
  refundRequest: {
    id: string;
    status: RegistrationRefundRequestStatus;
    amountPaise: number;
    createdAt: string;
  } | null;
  responses: RegistrationAnswer[];
}

export interface ReceiptLineItem {
  ticketId: string;
  name: string;
  unitPricePaise: number;
  discountPaise: number;
  taxPaise: number;
  platformFeePaise: number;
  feeTaxPaise: number;
  gatewayFeePaise: number;
  totalPaise: number;
}

export interface ReceiptRefund {
  id: string;
  amountPaise: number;
  status: ReceiptRefundStatus;
  createdAt: string;
  providerRefundId: string | null;
}

export interface ReceiptTotals {
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  feesPaise: number;
  totalPaise: number;
  refundedPaise: number;
  netPaidPaise: number;
}

export interface RegistrationOrder {
  id: string;
  reference: string;
  createdAt: string;
  registrationStatus: RegistrationStatus;
  paymentStatus: RegistrationPaymentStatus;
  isFree: boolean;
  currency: string;
  paymentProvider: string | null;
  transactionId: string | null;
  paidAt: string | null;
  couponCode: string | null;
  items: ReceiptLineItem[];
  totals: ReceiptTotals;
  refunds: ReceiptRefund[];
}

export interface EventRegistration {
  eventId: string;
  status: RegistrationStatus;
  location: RegistrationLocation;
  tickets: RegistrationTicket[];
  orders: RegistrationOrder[];
}
