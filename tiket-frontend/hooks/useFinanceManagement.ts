import { useState, useEffect, useCallback, useMemo } from "react";
import {
  getFinance,
  saveBankAccount as apiSaveBankAccount,
  requestPayout as apiRequestPayout,
  refundOrder as apiRefundOrder,
  decideRefundRequest as apiDecideRefundRequest,
} from "@/api/commerce";
import type {
  Finance,
  DailyRevenuePoint,
  TierRevenueSummary,
  OrganizerBankAccount,
  PayoutRequest,
  Refund,
  RefundRequestItem,
} from "@/types/commerce";
import type { Order } from "@/types/order";
import {
  bankAccountSchema,
  type BankAccountFormValues,
} from "@/lib/validators/finance.validator";
import { useLiveEvent, useEventVersion } from "@/hooks/useLiveEvent";
import { useLiveStore } from "@/store/useLiveStore";
import { useEventStore } from "@/store/useEventStore";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/errors";

export type DateRangeOption = "7d" | "30d" | "all";
export type LedgerTabOption = "orders" | "refund_requests" | "withdrawals";

export interface OrderLedgerLineItem {
  id: string;
  ticketId: string;
  name: string;
  unitPricePaise: number;
  discountPaise: number;
  ticketTaxPaise: number;
  platformFeePaise: number;
  feeTaxPaise: number;
  totalPaise: number;
  organizerNetPaise: number;
}

export interface OrderLedgerRow {
  orderId: string;
  buyerName: string;
  buyerEmail: string;
  ticketSummary: string;
  items: OrderLedgerLineItem[];
  grossPaise: number;
  discountPaise: number;
  platformFeePaise: number;
  taxesPaise: number;
  netPaise: number;
  totalPaidPaise: number;
  refundedPaise: number;
  activeRefundsPaise: number;
  remainingRefundablePaise: number;
  paymentStatus: Order["paymentStatus"];
  registrationStatus: Order["registrationStatus"];
  canRefund: boolean;
  refunds: Refund[];
  createdAt: string;
}

const ACTIVE_REFUND_STATUSES = new Set([
  "requested",
  "processing",
  "uncertain",
  "processed",
]);

const PAID_PAYMENT_STATUSES = new Set([
  "success",
  "partially_refunded",
  "refunded",
]);

export function useFinanceManagement(eventId: string) {
  useLiveEvent(eventId);
  const liveVersion = useEventVersion(eventId);
  const isLiveConnected = useLiveStore((state) => state.connected);
  const isOwner = useEventStore((state) => state.isOwner);
  const permissions = useEventStore((state) => state.permissions);

  const canManageRefunds = useMemo(
    () => isOwner || permissions.includes("manage_refunds"),
    [isOwner, permissions],
  );

  const [finance, setFinance] = useState<Finance | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(eventId));
  const [isSavingBank, setIsSavingBank] = useState<boolean>(false);
  const [isBankModalOpen, setIsBankModalOpen] = useState<boolean>(false);
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] =
    useState<boolean>(false);
  const [isSubmittingWithdrawal, setIsSubmittingWithdrawal] =
    useState<boolean>(false);
  const [refundTargetOrder, setRefundTargetOrder] =
    useState<OrderLedgerRow | null>(null);
  const [isIssuingRefund, setIsIssuingRefund] = useState<boolean>(false);
  const [decidingRequestId, setDecidingRequestId] = useState<string | null>(
    null,
  );

  const [dateRangeFilter, setDateRangeFilter] =
    useState<DateRangeOption>("30d");
  const [ledgerTab, setLedgerTabState] = useState<LedgerTabOption>("orders");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const setLedgerTab = useCallback((tab: LedgerTabOption) => {
    setLedgerTabState(tab);
    setStatusFilter("all");
  }, []);

  const loadFinance = useCallback(async () => {
    if (!eventId) return;
    setIsLoading(true);
    try {
      const data = await getFinance(eventId);
      setFinance(data);
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to load financial telemetry");
    } finally {
      setIsLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance, liveVersion]);

  const openBankModal = useCallback(() => setIsBankModalOpen(true), []);
  const closeBankModal = useCallback(() => setIsBankModalOpen(false), []);

  const openWithdrawModal = useCallback(() => setIsWithdrawModalOpen(true), []);
  const closeWithdrawModal = useCallback(
    () => setIsWithdrawModalOpen(false),
    [],
  );

  const openRefundModal = useCallback((order: OrderLedgerRow) => {
    setRefundTargetOrder(order);
  }, []);
  const closeRefundModal = useCallback(() => setRefundTargetOrder(null), []);

  const saveBankAccount = useCallback(
    async (payload: BankAccountFormValues): Promise<boolean> => {
      const result = bankAccountSchema.safeParse(payload);
      if (!result.success) {
        const firstError =
          result.error.errors[0]?.message || "Validation failed";
        toast.error(firstError);
        return false;
      }

      setIsSavingBank(true);
      try {
        await apiSaveBankAccount(eventId, {
          accountHolderName: result.data.accountHolderName,
          accountType: result.data.accountType,
          phone: result.data.phone,
          accountNumber: result.data.accountNumber,
          ifscCode: result.data.ifscCode,
          bankName: result.data.bankName,
          upiId: result.data.upiId?.trim() || null,
        });

        toast.success("Bank account saved successfully");
        await loadFinance();
        setIsBankModalOpen(false);
        return true;
      } catch (err) {
        toast.error(getErrorMessage(err) || "Failed to save bank account");
        return false;
      } finally {
        setIsSavingBank(false);
      }
    },
    [eventId, loadFinance],
  );

  const submitWithdrawal = useCallback(
    async (amountPaise: number, notes?: string): Promise<boolean> => {
      if (!eventId) return false;
      setIsSubmittingWithdrawal(true);
      try {
        await apiRequestPayout(eventId, {
          amountPaise,
          notes: notes?.trim() || null,
        });
        toast.success("Withdrawal request submitted");
        await loadFinance();
        setIsWithdrawModalOpen(false);
        return true;
      } catch (err) {
        toast.error(
          getErrorMessage(err) || "Failed to submit withdrawal request",
        );
        return false;
      } finally {
        setIsSubmittingWithdrawal(false);
      }
    },
    [eventId, loadFinance],
  );

  const issueRefund = useCallback(
    async (
      orderId: string,
      amountPaise: number,
      reason: string,
    ): Promise<boolean> => {
      if (!eventId) return false;
      setIsIssuingRefund(true);
      try {
        const idempotencyKey =
          typeof crypto !== "undefined" &&
          typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `refund-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

        await apiRefundOrder(
          eventId,
          orderId,
          amountPaise,
          reason.trim(),
          idempotencyKey,
        );
        toast.success("Refund queued successfully");
        await loadFinance();
        setRefundTargetOrder(null);
        return true;
      } catch (err) {
        toast.error(getErrorMessage(err) || "Failed to issue refund");
        return false;
      } finally {
        setIsIssuingRefund(false);
      }
    },
    [eventId, loadFinance],
  );

  const decideRefundRequest = useCallback(
    async (
      refundRequestId: string,
      decision: "approve" | "reject",
      reason?: string,
    ): Promise<boolean> => {
      if (!eventId) return false;
      setDecidingRequestId(refundRequestId);
      try {
        await apiDecideRefundRequest(
          eventId,
          refundRequestId,
          decision,
          reason,
        );
        toast.success(
          decision === "approve"
            ? "Refund request approved & refund queued"
            : "Refund request rejected",
        );
        await loadFinance();
        return true;
      } catch (err) {
        toast.error(
          getErrorMessage(err) || `Failed to ${decision} refund request`,
        );
        return false;
      } finally {
        setDecidingRequestId(null);
      }
    },
    [eventId, loadFinance],
  );

  const filteredDailyRevenue = useMemo<DailyRevenuePoint[]>(() => {
    const series = finance?.dailyRevenueSeries || [];
    if (dateRangeFilter === "all" || series.length === 0) return series;

    const days = dateRangeFilter === "7d" ? 7 : 30;
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);
    const cutoffStr = cutoffDate.toISOString().slice(0, 10);

    return series.filter((pt) => pt.date >= cutoffStr);
  }, [finance?.dailyRevenueSeries, dateRangeFilter]);

  const allOrders = useMemo<OrderLedgerRow[]>(() => {
    const rawOrders = finance?.orders || [];
    const rawItems = finance?.items || [];
    const rawRefunds = finance?.refunds || [];

    return rawOrders
      .filter((entry) => PAID_PAYMENT_STATUSES.has(entry.order.paymentStatus))
      .map((entry) => {
        const o = entry.order;
        const ordItems: OrderLedgerLineItem[] = rawItems
          .filter((it) => it.orderId === o.id)
          .map((it) => ({
            id: it.id,
            ticketId: it.ticketId,
            name: it.name,
            unitPricePaise: it.unitPricePaise,
            discountPaise: it.discountPaise || 0,
            ticketTaxPaise: it.ticketTaxPaise || 0,
            platformFeePaise: it.platformFeePaise || 0,
            feeTaxPaise: it.feeTaxPaise || 0,
            totalPaise: it.totalPaise,
            organizerNetPaise:
              it.organizerNetPaise !== undefined &&
              !Number.isNaN(it.organizerNetPaise)
                ? it.organizerNetPaise
                : it.unitPricePaise - (it.discountPaise || 0),
          }));

        const ordRefunds = rawRefunds.filter((r) => r.orderId === o.id);
        const grossPaise = ordItems.length
          ? ordItems.reduce((sum, it) => sum + it.unitPricePaise, 0)
          : o.totalPaise;
        const discountPaise = ordItems.reduce(
          (sum, it) => sum + it.discountPaise,
          0,
        );
        const platformFeePaise = ordItems.reduce(
          (sum, it) => sum + it.platformFeePaise,
          0,
        );
        const taxesPaise = ordItems.reduce(
          (sum, it) => sum + it.ticketTaxPaise + it.feeTaxPaise,
          0,
        );
        const netPaise = ordItems.length
          ? ordItems.reduce((sum, it) => sum + it.organizerNetPaise, 0)
          : (o.organizerNetPaise ?? o.totalPaise);

        const refundedPaise = ordRefunds
          .filter((r) => r.status === "processed")
          .reduce((sum, r) => sum + r.amountPaise, 0);
        const activeRefundsPaise = ordRefunds
          .filter((r) => ACTIVE_REFUND_STATUSES.has(r.status))
          .reduce((sum, r) => sum + r.amountPaise, 0);
        const remainingRefundablePaise = Math.max(
          0,
          o.totalPaise - activeRefundsPaise,
        );

        const ticketSummary =
          ordItems.length === 0
            ? "Ticket Order"
            : ordItems.length === 1
              ? ordItems[0].name
              : `${ordItems[0].name} (+${ordItems.length - 1})`;

        const canRefund =
          canManageRefunds &&
          (o.paymentStatus === "success" ||
            o.paymentStatus === "partially_refunded") &&
          remainingRefundablePaise > 0;

        return {
          orderId: o.id,
          buyerName: entry.attendee?.name || "Guest",
          buyerEmail: entry.attendee?.email || "—",
          ticketSummary,
          items: ordItems,
          grossPaise,
          discountPaise,
          platformFeePaise,
          taxesPaise,
          netPaise,
          totalPaidPaise: o.totalPaise,
          refundedPaise,
          activeRefundsPaise,
          remainingRefundablePaise,
          paymentStatus: o.paymentStatus,
          registrationStatus: o.registrationStatus,
          canRefund,
          refunds: ordRefunds,
          createdAt: o.createdAt || new Date().toISOString(),
        };
      });
  }, [finance?.orders, finance?.items, finance?.refunds, canManageRefunds]);

  const allRefundRequests = useMemo<RefundRequestItem[]>(
    () => finance?.refundRequests || [],
    [finance?.refundRequests],
  );

  const pendingRefundRequestsCount = useMemo(
    () => allRefundRequests.filter((r) => r.status === "pending").length,
    [allRefundRequests],
  );

  const allPayouts = useMemo<PayoutRequest[]>(
    () => finance?.payouts || [],
    [finance?.payouts],
  );

  const filteredOrders = useMemo<OrderLedgerRow[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return allOrders.filter((row) => {
      if (statusFilter !== "all" && row.paymentStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.orderId.toLowerCase().includes(q) ||
        row.buyerName.toLowerCase().includes(q) ||
        row.buyerEmail.toLowerCase().includes(q) ||
        row.ticketSummary.toLowerCase().includes(q)
      );
    });
  }, [allOrders, searchQuery, statusFilter]);

  const filteredRefundRequests = useMemo<RefundRequestItem[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRefundRequests.filter((req) => {
      if (statusFilter !== "all" && req.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        req.orderId.toLowerCase().includes(q) ||
        req.attendee.name.toLowerCase().includes(q) ||
        req.attendee.email.toLowerCase().includes(q) ||
        req.ticketTypeName.toLowerCase().includes(q) ||
        (req.reason && req.reason.toLowerCase().includes(q))
      );
    });
  }, [allRefundRequests, searchQuery, statusFilter]);

  const filteredPayouts = useMemo<PayoutRequest[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPayouts.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.id.toLowerCase().includes(q) ||
        p.bankSnapshot.bankName.toLowerCase().includes(q) ||
        p.bankSnapshot.maskedAccountNumber.toLowerCase().includes(q) ||
        (p.referenceNumber && p.referenceNumber.toLowerCase().includes(q)) ||
        (p.notes && p.notes.toLowerCase().includes(q))
      );
    });
  }, [allPayouts, searchQuery, statusFilter]);

  const summary = useMemo(() => {
    const s = finance?.summary;
    const grossSalesPaise =
      s?.grossSalesPaise ??
      finance?.grossRevenuePaise ??
      s?.grossRevenuePaise ??
      finance?.capturedPaise ??
      0;
    const totalDiscountsPaise =
      s?.totalDiscountsPaise ?? finance?.totalDiscountsPaise ?? 0;
    const platformFeesPaise =
      s?.platformFeesPaise ?? finance?.platformFeesPaise ?? 0;
    const gatewayFeesPaise = s?.gatewayFeesPaise ?? 0;
    const taxesPaise = s?.taxesPaise ?? 0;
    const totalRefundedPaise =
      s?.totalRefundedPaise ?? finance?.totalRefundedPaise ?? 0;
    const netEarningsPaise =
      s?.netEarningsPaise ??
      finance?.netOrganizerRevenuePaise ??
      s?.netOrganizerRevenuePaise ??
      0;
    const withdrawnOrPendingPaise = s?.withdrawnOrPendingPaise ?? 0;
    const availableToWithdrawPaise = s?.availableToWithdrawPaise ?? 0;
    const paidOrdersCount =
      s?.paidOrdersCount ?? finance?.paidOrdersCount ?? allOrders.length;
    const refundedOrdersCount =
      s?.refundedOrdersCount ?? finance?.refundedOrdersCount ?? 0;

    return {
      grossSalesPaise,
      grossRevenuePaise: s?.grossRevenuePaise ?? grossSalesPaise,
      totalDiscountsPaise,
      platformFeesPaise,
      gatewayFeesPaise,
      taxesPaise,
      totalRefundedPaise,
      netEarningsPaise,
      netOrganizerRevenuePaise: s?.netOrganizerRevenuePaise ?? netEarningsPaise,
      withdrawnOrPendingPaise,
      availableToWithdrawPaise,
      paidOrdersCount,
      refundedOrdersCount,
    };
  }, [finance, allOrders.length]);

  const exportCsv = useCallback(() => {
    if (typeof window === "undefined") return;

    const escapeCsv = (val: string | number | null | undefined): string => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const summaryRows = [
      ["Summary Metric", "Amount (INR)"],
      ["Gross Sales", (summary.grossSalesPaise / 100).toFixed(2)],
      ["Total Discounts", (summary.totalDiscountsPaise / 100).toFixed(2)],
      ["Platform Fees", (summary.platformFeesPaise / 100).toFixed(2)],
      ["Gateway Fees", (summary.gatewayFeesPaise / 100).toFixed(2)],
      ["Taxes", (summary.taxesPaise / 100).toFixed(2)],
      ["Total Refunded", (summary.totalRefundedPaise / 100).toFixed(2)],
      ["Net Earnings", (summary.netEarningsPaise / 100).toFixed(2)],
      [
        "Withdrawn or Pending",
        (summary.withdrawnOrPendingPaise / 100).toFixed(2),
      ],
      [
        "Available to Withdraw",
        (summary.availableToWithdrawPaise / 100).toFixed(2),
      ],
      [],
    ];

    const headers = [
      "Order ID",
      "Buyer Name",
      "Buyer Email",
      "Tickets",
      "Gross (INR)",
      "Discount (INR)",
      "Platform Fee (INR)",
      "Net Organizer (INR)",
      "Paid Total (INR)",
      "Refunded (INR)",
      "Payment Status",
      "Date",
    ];

    const orderRows = filteredOrders.map((row) => [
      row.orderId,
      row.buyerName,
      row.buyerEmail,
      row.ticketSummary,
      (row.grossPaise / 100).toFixed(2),
      (row.discountPaise / 100).toFixed(2),
      (row.platformFeePaise / 100).toFixed(2),
      (row.netPaise / 100).toFixed(2),
      (row.totalPaidPaise / 100).toFixed(2),
      (row.refundedPaise / 100).toFixed(2),
      row.paymentStatus,
      row.createdAt,
    ]);

    const csvContent = [
      ...summaryRows.map((r) => r.map(escapeCsv).join(",")),
      headers.map(escapeCsv).join(","),
      ...orderRows.map((r) => r.map(escapeCsv).join(",")),
    ].join("\n");

    const filename = `finance-ledger-${eventId.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.csv`;
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("Exported paid orders & earnings summary to CSV");
  }, [eventId, filteredOrders, summary]);

  const bankAccount: OrganizerBankAccount | null = finance?.bankAccount ?? null;
  const revenueByTier: TierRevenueSummary[] = finance?.revenueByTier || [];

  return {
    finance,
    summary,
    bankAccount,
    revenueByTier,
    dailyRevenueSeries: filteredDailyRevenue,
    orders: filteredOrders,
    refundRequests: filteredRefundRequests,
    payouts: filteredPayouts,
    allOrdersCount: allOrders.length,
    allRefundRequestsCount: allRefundRequests.length,
    pendingRefundRequestsCount,
    allPayoutsCount: allPayouts.length,
    canManageRefunds,
    isOwner,
    isLoading,
    isSavingBank,
    isBankModalOpen,
    openBankModal,
    closeBankModal,
    isWithdrawModalOpen,
    openWithdrawModal,
    closeWithdrawModal,
    isSubmittingWithdrawal,
    submitWithdrawal,
    refundTargetOrder,
    openRefundModal,
    closeRefundModal,
    isIssuingRefund,
    issueRefund,
    decidingRequestId,
    decideRefundRequest,
    dateRangeFilter,
    setDateRangeFilter,
    ledgerTab,
    setLedgerTab,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    isLiveConnected,
    refresh: loadFinance,
    saveBankAccount,
    exportCsv,
  };
}
