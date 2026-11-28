import type { TicketType } from "./ticketType";
import type { Order } from "./order";
export interface Availability {
  version: number;
  remaining: number | null;
  serverTime: string;
  tiers: (TicketType & { remaining: number | null })[];
}
export interface PriceLine {
  ticketTypeId: string;
  unitPricePaise: number;
  discountPaise: number;
  ticketTaxPaise: number;
  platformFeePaise: number;
  feeTaxPaise: number;
  totalPaise: number;
  passFeeToCustomer?: boolean;
  organizerNetPaise?: number;
}
export interface QuoteCoupon {
  code: string;
  kind: "percent" | "fixed" | "access";
  value: number;
  ticketTypeIds: string[];
}
export interface Quote {
  totalPaise: number;
  currency: string;
  lines: PriceLine[];
  policy: {
    version: string;
    ticketTaxBps?: number;
    platformFeeBps?: number;
    platformFeePaise?: number;
    feeTaxBps?: number;
  };
  coupon?: QuoteCoupon | null;
}
export interface Refund {
  id: string;
  orderId: string;
  amountPaise: number;
  status: string;
  reason: string;
  error: string | null;
  providerRefundId?: string | null;
  createdAt?: string;
}

export interface OrganizerBankAccount {
  userId?: string;
  accountHolderName: string;
  accountType?: "current" | "saving";
  phone?: string;
  accountNumber: string;
  maskedAccountNumber?: string;
  ifscCode: string;
  bankName: string;
  upiId?: string | null;
  gatewayAccountId?: string | null;
  onboardingStatus?: string;
  configured?: boolean;
  status?: "active" | "under_review" | "needs_clarification";
  updatedAt?: string;
}

export interface BankAccountSummary {
  configured: boolean;
  accountHolderName?: string;
  accountType?: "current" | "saving";
  bankName?: string;
  maskedAccountNumber?: string;
  accountNumber?: string;
  ifscCode?: string;
  phone?: string;
  gatewayAccountId?: string;
  status?: "active" | "under_review" | "needs_clarification";
}

export interface PayoutRequest {
  id: string;
  eventId: string;
  requestedBy: string;
  amountPaise: number;
  status: "requested" | "processing" | "paid" | "rejected";
  bankSnapshot: {
    accountHolderName: string;
    maskedAccountNumber: string;
    ifscCode: string;
    bankName: string;
    upiId?: string | null;
  };
  referenceNumber?: string | null;
  gatewayPayoutId?: string | null;
  gatewaySettlementId?: string | null;
  processedAt?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailyRevenuePoint {
  date: string;
  grossPaise: number;
  netPaise: number;
  refundsPaise: number;
  ordersCount: number;
}

export interface TierRevenueSummary {
  ticketTypeId: string;
  ticketTypeName: string;
  ticketsSold: number;
  grossPaise: number;
  netPaise: number;
}

export interface TransferRecord {
  orderId: string;
  buyerName: string;
  buyerEmail: string;
  ticketTypeName: string;
  couponCode: string | null;
  grossPaise: number;
  discountPaise: number;
  feePaise: number;
  netPaise: number;
  transferId: string | null;
  status: "pending" | "in_cycle" | "settled" | "reversed";
  createdAt: string;
}

export interface SettlementRecord {
  id: string;
  settlementId: string;
  utr: string | null;
  referenceNumber: string | null;
  amountPaise: number;
  status: "settled" | "processing" | "failed";
  settledAt: string;
}

export interface FinanceSummary {
  grossSalesPaise: number;
  totalDiscountsPaise: number;
  platformFeesPaise: number;
  taxesPaise: number;
  totalRefundedPaise: number;
  netEarningsPaise: number;
  withdrawnOrPendingPaise: number;
  availableToWithdrawPaise: number;
  unsettledBalancePaise?: number;
  settledBalancePaise?: number;
  grossRevenuePaise?: number;
  netOrganizerRevenuePaise?: number;
  paidOrdersCount?: number;
  refundedOrdersCount?: number;
}

export interface RefundRequestItem {
  id: string;
  ticketId: string;
  orderId: string;
  userId: string;
  amount: string;
  amountPaise: number;
  status: "pending" | "approved" | "rejected" | "processed";
  reason: string | null;
  createdAt: string;
  updatedAt: string;
  attendee: {
    name: string;
    email: string;
  };
  ticketTypeName: string;
}

export interface Finance {
  capturedPaise: number;
  orders: { order: Order; attendee: { name: string; email: string } }[];
  refunds: Refund[];
  refundRequests?: RefundRequestItem[];
  items: (PriceLine & {
    id: string;
    orderId: string;
    name: string;
    ticketId: string;
  })[];
  summary?: FinanceSummary;
  grossRevenuePaise?: number;
  totalDiscountsPaise?: number;
  platformFeesPaise?: number;
  netOrganizerRevenuePaise?: number;
  unsettledBalancePaise?: number;
  settledBalancePaise?: number;
  totalRefundedPaise?: number;
  refundedOrdersCount?: number;
  paidOrdersCount?: number;
  dailyRevenueSeries?: DailyRevenuePoint[];
  revenueByTier?: TierRevenueSummary[];
  transfers?: TransferRecord[];
  settlements?: SettlementRecord[];
  bankAccount?: OrganizerBankAccount | null;
  payouts?: PayoutRequest[];
}

export interface SaveBankAccountPayload {
  accountHolderName: string;
  accountType?: "current" | "saving";
  phone?: string;
  accountNumber: string;
  ifscCode: string;
  bankName: string;
  upiId?: string | null;
}

export interface RequestPayoutPayload {
  amountPaise: number;
  notes?: string | null;
}
export interface Coupon {
  id?: string;
  code: string;
  kind: "percent" | "fixed" | "access";
  value: number;
  ticketTypeIds: string[];
  maxUses: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
  isActive: boolean;
}

export interface SmtpMailPayload {
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password?: string;
  fromEmail: string;
  fromName?: string;
}
export type MailConfig = {
  provider?: "smtp";
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password?: string;
  fromEmail: string;
  fromName?: string;
};

export interface BlacklistEntry {
  id: string;
  organizationId: string;
  eventId: string | null;
  targetUserId: string | null;
  pattern: string | null;
  reason: string | null;
  createdBy: string | null;
  createdAt: string;
  user?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface CreateBlacklistPayload {
  targetUserId?: string;
  pattern?: string;
  scope?: "event" | "organization";
  reason?: string;
  cancelExistingTickets?: boolean;
}

