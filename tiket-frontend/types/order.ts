export interface PriceLine {
  ticketTypeId: string;
  unitPricePaise: number;
  discountPaise: number;
  ticketTaxPaise: number;
  platformFeePaise: number;
  feeTaxPaise: number;
  gatewayFeePaise?: number;
  totalPaise: number;
  passFeeToCustomer?: boolean;
  organizerNetPaise?: number;
}

export interface OrderItem extends PriceLine {
  id: string;
  orderId: string;
  ticketId: string;
  name: string;
  passFeeToCustomer: boolean;
  organizerNetPaise: number;
  policy: {
    isRefundable: boolean;
    refundableUntil: string | null;
    isTransferable: boolean;
    maxTransfers: number;
    passFeeToCustomer: boolean;
  };
}

export interface PurchaseFormResponse {
  fieldId: string;
  /** A list of options for a Multi Select question, text otherwise. */
  responseValue: string | string[];
}

export interface GuestIdentity {
  name: string;
  email: string;
}

export interface CreateOrderPayload {
  eventId: string;
  ticketTypeId: string;
  /** Set when the buyer is not signed in; the order attaches to this email. */
  guest?: GuestIdentity;
  formResponses?: PurchaseFormResponse[];
  code?: string;
}

export interface Order {
  id: string;
  eventId: string;
  userId: string;
  totalAmount: string;
  totalPaise: number;
  expiresAt: string | null;
  reservationState: "held" | "confirmed" | "released";
  registrationStatus:
    | "checkout"
    | "confirmed"
    | "pending_approval"
    | "declined"
    | "cancelled"
    | "expired"
    | "refund_pending";
  paymentStatus:
    | "pending"
    | "success"
    | "failed"
    | "refunded"
    | "partially_refunded";
  paymentProvider: string | null;
  paymentIntentId: string | null;
  organizerNetPaise?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Ticket {
  id: string;
  orderId: string;
  ticketTypeId: string;
  userId: string;
  eventId: string;
  qrCode: string;
  status:
    | "active"
    | "cancelled"
    | "transferred"
    | "used"
    | "pending"
    | "pending_approval"
    | "refunded";
  transferCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RazorpayOrderData {
  id: string;
  amount: number;
  currency: string;
  keyId: string;
}

export interface OrderSummary {
  id: string;
  eventId: string;
  status: "pending" | "completed" | "pending_approval";
  totalAmount: string;
  discountAmount?: string;
}

export interface CreateOrderResponse {
  order: OrderSummary & Partial<Order>;
  ticketId?: string | null;
  serverTime?: string;
  items?: PriceLine[];
  tickets?: Ticket[];
  razorpayOrder?: RazorpayOrderData | null;
  /** Only returned to guests. Authorizes follow-up calls for this order. */
  orderToken?: string;
}

export interface PayOrderResponse {
  message: string;
  order: Order;
}
