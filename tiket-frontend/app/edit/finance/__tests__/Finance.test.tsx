import "@/happydom";
import { describe, expect, test, mock, beforeEach } from "bun:test";
import React from "react";

// Bridge duplicate React instances between root @testing-library/react and frontend node_modules/react
try {
  const rFrontend = require("react");
  const rTesting = require(
    require.resolve("react", {
      paths: [require.resolve("@testing-library/react")],
    }),
  );
  const i1 =
    rFrontend.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const i2 =
    rTesting.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  if (i1 && i2 && i1 !== i2) {
    Object.defineProperty(i1, "H", {
      get() {
        return i2.H;
      },
      set(v) {
        i2.H = v;
      },
    });
    Object.defineProperty(i1, "A", {
      get() {
        return i2.A;
      },
      set(v) {
        i2.A = v;
      },
    });
  }
} catch {
  // Ignore if unified
}

import { render, fireEvent, waitFor, screen } from "@testing-library/react";
import "@/testing-library";
import { testRouterState } from "@/testing-library";
import type { Finance } from "@/types/commerce";
import { useEventStore } from "@/store/useEventStore";
import BankAccountCard from "../components/BankAccountCard";
import BankAccountModal from "../components/BankAccountModal";
import FinanceCharts from "../components/FinanceCharts";
import FinancePage from "@/app/edit/finance/page";

// --- Mock Realtime Hook ---
mock.module("@/hooks/useLiveEvent", () => ({
  useLiveEvent: () => {},
  useEventVersion: () => 1,
  useEventRevision: () => 1,
}));

// --- Mock Sonner ---
mock.module("sonner", () => ({
  toast: {
    success: mock(),
    error: mock(),
    info: mock(),
  },
}));

const mockFinanceData: Finance = {
  capturedPaise: 250000,
  grossRevenuePaise: 250000,
  netOrganizerRevenuePaise: 235000,
  totalDiscountsPaise: 10000,
  platformFeesPaise: 15000,
  totalRefundedPaise: 25000,
  refundedOrdersCount: 1,
  paidOrdersCount: 2,
  dailyRevenueSeries: [
    {
      date: "2026-11-10",
      grossPaise: 150000,
      netPaise: 140000,
      refundsPaise: 0,
      ordersCount: 1,
    },
    {
      date: "2026-11-11",
      grossPaise: 100000,
      netPaise: 95000,
      refundsPaise: 25000,
      ordersCount: 1,
    },
  ],
  revenueByTier: [
    {
      ticketTypeId: "tt-1",
      ticketTypeName: "VIP Pass",
      ticketsSold: 1,
      grossPaise: 150000,
      netPaise: 140000,
    },
    {
      ticketTypeId: "tt-2",
      ticketTypeName: "General Pass",
      ticketsSold: 1,
      grossPaise: 100000,
      netPaise: 95000,
    },
  ],
  orders: [
    {
      order: {
        id: "ord-test-101",
        eventId: "evt-test-101",
        userId: "usr-buyer-1",
        totalAmount: "1500.00",
        totalPaise: 150000,
        expiresAt: null,
        reservationState: "confirmed",
        registrationStatus: "confirmed",
        paymentStatus: "success",
        paymentProvider: "razorpay",
        paymentIntentId: "order_rzp_101",
        organizerNetPaise: 140000,
        createdAt: "2026-11-10T10:00:00.000Z",
        updatedAt: "2026-11-10T10:00:00.000Z",
      },
      attendee: {
        name: "Jane Smith",
        email: "jane@example.com",
      },
    },
    {
      order: {
        id: "ord-test-102",
        eventId: "evt-test-101",
        userId: "usr-buyer-2",
        totalAmount: "1000.00",
        totalPaise: 100000,
        expiresAt: null,
        reservationState: "confirmed",
        registrationStatus: "confirmed",
        paymentStatus: "partially_refunded",
        paymentProvider: "razorpay",
        paymentIntentId: "order_rzp_102",
        organizerNetPaise: 95000,
        createdAt: "2026-11-11T12:00:00.000Z",
        updatedAt: "2026-11-11T12:00:00.000Z",
      },
      attendee: {
        name: "Bob Wilson",
        email: "bob@example.com",
      },
    },
  ],
  items: [
    {
      id: "item-101",
      orderId: "ord-test-101",
      ticketId: "tkt-101",
      ticketTypeId: "tt-1",
      name: "VIP Pass",
      unitPricePaise: 150000,
      discountPaise: 0,
      ticketTaxPaise: 0,
      platformFeePaise: 10000,
      feeTaxPaise: 0,
      totalPaise: 150000,
      organizerNetPaise: 140000,
    },
    {
      id: "item-102",
      orderId: "ord-test-102",
      ticketId: "tkt-102",
      ticketTypeId: "tt-2",
      name: "General Pass",
      unitPricePaise: 100000,
      discountPaise: 10000,
      ticketTaxPaise: 0,
      platformFeePaise: 5000,
      feeTaxPaise: 0,
      totalPaise: 90000,
      organizerNetPaise: 95000,
    },
  ],
  refunds: [
    {
      id: "ref-102",
      orderId: "ord-test-102",
      amountPaise: 25000,
      status: "processed",
      reason: "Partial goodwill adjustment",
      error: null,
      providerRefundId: "rfnd_rzp_102",
    },
  ],
  refundRequests: [
    {
      id: "rr-101",
      ticketId: "tkt-101",
      orderId: "ord-test-101",
      userId: "usr-buyer-1",
      amount: "1500.00",
      amountPaise: 150000,
      status: "pending",
      reason: "Schedule conflict",
      createdAt: "2026-11-12T09:00:00.000Z",
      updatedAt: "2026-11-12T09:00:00.000Z",
      attendee: {
        name: "Jane Smith",
        email: "jane@example.com",
      },
      ticketTypeName: "VIP Pass",
    },
  ],
  summary: {
    grossSalesPaise: 250000,
    grossRevenuePaise: 250000,
    totalDiscountsPaise: 10000,
    platformFeesPaise: 15000,
    gatewayFeesPaise: 5000,
    taxesPaise: 0,
    totalRefundedPaise: 25000,
    netEarningsPaise: 210000,
    netOrganizerRevenuePaise: 235000,
    withdrawnOrPendingPaise: 100000,
    availableToWithdrawPaise: 110000,
    paidOrdersCount: 2,
    refundedOrdersCount: 1,
  },
  bankAccount: {
    accountHolderName: "Jane Doe",
    accountType: "current",
    phone: "9876543210",
    accountNumber: "123456789012",
    maskedAccountNumber: "•••• •••• 9012",
    ifscCode: "HDFC0001234",
    bankName: "HDFC Bank",
    upiId: "jane@hdfcbank",
    configured: true,
    updatedAt: "2026-11-14T10:00:00.000Z",
  },
  payouts: [
    {
      id: "payout-101",
      eventId: "evt-test-101",
      requestedBy: "usr-1",
      amountPaise: 100000,
      status: "paid",
      bankSnapshot: {
        accountHolderName: "Jane Doe",
        maskedAccountNumber: "••••••••9012",
        ifscCode: "HDFC0001234",
        bankName: "HDFC Bank",
        upiId: "jane@hdfcbank",
      },
      referenceNumber: "UTR123456789",
      processedAt: "2026-11-12T15:00:00.000Z",
      notes: "Batch 1",
      createdAt: "2026-11-12T14:00:00.000Z",
      updatedAt: "2026-11-12T15:00:00.000Z",
    },
  ],
};

let currentFinanceResponse: Finance = mockFinanceData;

const mockSaveBankAccount = mock(() =>
  Promise.resolve({
    success: true,
    bankAccount: mockFinanceData.bankAccount!,
  }),
);
const mockGetFinance = mock(() => Promise.resolve(currentFinanceResponse));
const mockRequestPayout = mock(() =>
  Promise.resolve({
    id: "payout-new",
    eventId: "evt-test-101",
    requestedBy: "usr-1",
    amountPaise: 50000,
    status: "requested" as const,
    bankSnapshot: {
      accountHolderName: "Jane Doe",
      maskedAccountNumber: "••••••••9012",
      ifscCode: "HDFC0001234",
      bankName: "HDFC Bank",
    },
    createdAt: "2026-11-14T10:00:00.000Z",
    updatedAt: "2026-11-14T10:00:00.000Z",
  }),
);
const mockRefundOrder = mock(() =>
  Promise.resolve({
    id: "refund-new",
    orderId: "ord-test-101",
    amountPaise: 50000,
    status: "requested",
    reason: "Customer requested",
    error: null,
  }),
);
const mockDecideRefundRequest = mock(() =>
  Promise.resolve({
    refundRequest: {
      ...mockFinanceData.refundRequests![0],
      status: "approved" as const,
    },
    refund: {
      id: "refund-rr-1",
      orderId: "ord-test-101",
      amountPaise: 150000,
      status: "requested",
      reason: "Schedule conflict",
      error: null,
    },
  }),
);

mock.module("@/api/commerce", () => ({
  upsertBankAccount: mockSaveBankAccount,
  saveBankAccount: mockSaveBankAccount,
  getEventFinance: mockGetFinance,
  getFinance: mockGetFinance,
  requestPayout: mockRequestPayout,
  refundOrder: mockRefundOrder,
  decideRefundRequest: mockDecideRefundRequest,
}));

describe("Finance Module Components & Integration", () => {
  beforeEach(() => {
    testRouterState.params = {
      ...testRouterState.params,
      eventId: "evt-test-101",
    };
    currentFinanceResponse = mockFinanceData;
    useEventStore.setState({
      isOwner: true,
      permissions: [],
      fees: { platformFeePercent: 4, gatewayFeePercent: 2.7 },
    });
    mockSaveBankAccount.mockClear();
    mockGetFinance.mockClear();
    mockRequestPayout.mockClear();
    mockRefundOrder.mockClear();
    mockDecideRefundRequest.mockClear();
  });

  describe("BankAccountCard", () => {
    test("renders a compact configured state with bank, masked account, holder, and an edit action", () => {
      const onOpenModal = mock();
      const { getByText, queryByText } = render(
        <BankAccountCard
          bankAccount={mockFinanceData.bankAccount}
          onOpenModal={onOpenModal}
        />,
      );

      expect(getByText("HDFC Bank · •••• •••• 9012")).toBeDefined();
      expect(getByText("Jane Doe · Current")).toBeDefined();
      expect(queryByText(/Razorpay Route/i)).toBeNull();
      // Full details (IFSC, UPI) live in the edit modal, not on the page.
      expect(queryByText("HDFC0001234")).toBeNull();

      fireEvent.click(getByText("Edit"));
      expect(onOpenModal).toHaveBeenCalled();
    });

    test("renders not-configured state when bank account is missing", () => {
      const onOpenModal = mock();
      const { getByText, queryByText } = render(
        <BankAccountCard bankAccount={null} onOpenModal={onOpenModal} />,
      );

      expect(getByText("No bank account yet")).toBeDefined();
      expect(queryByText(/HDFC Bank/)).toBeNull();

      fireEvent.click(getByText("Add Bank Account"));
      expect(onOpenModal).toHaveBeenCalled();
    });
  });

  describe("BankAccountModal", () => {
    test("validates IFSC code and account number mismatch inline", async () => {
      const onSave = mock(async () => {});
      const onClose = mock();

      render(
        <BankAccountModal
          isOpen={true}
          initialAccount={null}
          isSubmitting={false}
          onClose={onClose}
          onSave={onSave}
        />,
      );

      expect(screen.getByText("Add Bank Account")).toBeDefined();

      fireEvent.change(screen.getByTestId("bank-holder-input"), {
        target: { value: "Test Holder" },
      });
      fireEvent.change(screen.getByTestId("bank-phone-input"), {
        target: { value: "9876543210" },
      });
      fireEvent.change(screen.getByTestId("bank-name-input"), {
        target: { value: "HDFC Bank" },
      });
      fireEvent.change(screen.getByTestId("bank-ifsc-input"), {
        target: { value: "INVALIDIFSC" },
      });
      fireEvent.change(screen.getByTestId("bank-account-number-input"), {
        target: { value: "1234567890" },
      });
      fireEvent.change(
        screen.getByTestId("confirm-bank-account-number-input"),
        { target: { value: "9876543210" } },
      );

      fireEvent.click(screen.getByTestId("bank-modal-save-btn"));

      await waitFor(() => {
        expect(
          screen.getByText(
            "Enter a valid 11-character IFSC code (e.g. HDFC0001234)",
          ),
        ).toBeDefined();
        expect(screen.getByText("Account numbers do not match")).toBeDefined();
        expect(onSave).not.toHaveBeenCalled();
      });
    });

    test("submits valid bank account with optional UPI ID and account type", async () => {
      const onSave = mock(async () => {});
      const onClose = mock();

      render(
        <BankAccountModal
          isOpen={true}
          initialAccount={null}
          isSubmitting={false}
          onClose={onClose}
          onSave={onSave}
        />,
      );

      fireEvent.click(screen.getByTestId("account-type-saving"));
      fireEvent.change(screen.getByTestId("bank-holder-input"), {
        target: { value: "Jane Doe" },
      });
      fireEvent.change(screen.getByTestId("bank-phone-input"), {
        target: { value: "9876543210" },
      });
      fireEvent.change(screen.getByTestId("bank-name-input"), {
        target: { value: "HDFC Bank" },
      });
      fireEvent.change(screen.getByTestId("bank-ifsc-input"), {
        target: { value: "HDFC0001234" },
      });
      fireEvent.change(screen.getByTestId("bank-account-number-input"), {
        target: { value: "123456789012" },
      });
      fireEvent.change(
        screen.getByTestId("confirm-bank-account-number-input"),
        { target: { value: "123456789012" } },
      );
      fireEvent.change(screen.getByTestId("bank-upi-input"), {
        target: { value: "jane@hdfcbank" },
      });

      fireEvent.click(screen.getByTestId("bank-modal-save-btn"));

      await waitFor(() => {
        expect(onSave).toHaveBeenCalledWith({
          accountHolderName: "Jane Doe",
          accountType: "saving",
          phone: "9876543210",
          bankName: "HDFC Bank",
          accountNumber: "123456789012",
          confirmAccountNumber: "123456789012",
          ifscCode: "HDFC0001234",
          upiId: "jane@hdfcbank",
        });
      });
    });
  });

  describe("FinanceCharts", () => {
    test("renders the net revenue chart and a collapsible tier breakdown", () => {
      const { getByText, queryByText, getByTestId } = render(
        <FinanceCharts
          dailyRevenueSeries={mockFinanceData.dailyRevenueSeries}
          revenueByTier={mockFinanceData.revenueByTier}
        />,
      );

      expect(getByText("Net Revenue")).toBeDefined();
      expect(queryByText("VIP Pass")).toBeNull();

      const toggle = getByTestId("toggle-tier-breakdown");
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      fireEvent.click(toggle);

      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(getByText("VIP Pass")).toBeDefined();
      expect(getByText("General Pass")).toBeDefined();
    });
  });

  describe("FinancePage Custodial Ledger & Flows", () => {
    test("renders balance and earnings cards from finance.summary and pending refund requests badge", async () => {
      const { getByText, getByTestId } = render(<FinancePage />);

      await waitFor(() => {
        expect(mockGetFinance).toHaveBeenCalledWith("evt-test-101");
      });

      expect(getByText("Gross Sales")).toBeDefined();
      expect(getByText("Net Earnings")).toBeDefined();
      expect(getByText("Available to Withdraw")).toBeDefined();
      expect(getByText("₹2,500.00")).toBeDefined();
      expect(getByText("₹2,100.00")).toBeDefined();
      expect(getByText("₹1,100.00")).toBeDefined();
      // Fees and refunds are folded into the Net Earnings caption.
      expect(getByText("After ₹200.00 fees, ₹250.00 refunded")).toBeDefined();
      expect(getByTestId("pending-refund-requests-badge").textContent).toBe("1");
    });

    test("shows platform and gateway fees with their rates and share of gross sales", async () => {
      const { getByTestId } = render(<FinancePage />);
      await waitFor(() => {
        expect(getByTestId("fees-total").textContent).toBe("₹200.00");
      });
      expect(getByTestId("platform-fees-amount").textContent).toBe("₹150.00");
      expect(getByTestId("gateway-fees-amount").textContent).toBe("₹50.00");
      expect(getByTestId("platform-rate").textContent).toBe("4%");
      expect(getByTestId("gateway-rate").textContent).toBe("2.7%");
      expect(getByTestId("fees-share").textContent).toBe(
        "8.00% of gross sales",
      );
    });
    test("omits the fee rates until they are loaded but still shows amounts", async () => {
      useEventStore.setState({ fees: null });
      const { getByTestId, queryByTestId } = render(<FinancePage />);
      await waitFor(() => {
        expect(getByTestId("fees-total").textContent).toBe("₹200.00");
      });
      expect(queryByTestId("platform-rate")).toBeNull();
      expect(queryByTestId("gateway-rate")).toBeNull();
    });    test("WithdrawModal validates against availableToWithdrawPaise and submits requestPayout", async () => {
      render(<FinancePage />);

      await waitFor(() => {
        expect(mockGetFinance).toHaveBeenCalledWith("evt-test-101");
      });

      const withdrawBtn = screen.getByTestId("withdraw-funds-btn");
      expect((withdrawBtn as HTMLButtonElement).disabled).toBe(false);
      fireEvent.click(withdrawBtn);

      const amountInput = await screen.findByTestId("withdraw-amount-input");
      const notesInput = screen.getByTestId("withdraw-notes-input");
      const submitBtn = screen.getByTestId("withdraw-submit-btn");

      // Over available balance (1100.00) -> inline error
      fireEvent.change(amountInput, { target: { value: "1200" } });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(
          screen.getByText(/Withdrawal cannot exceed available balance/i),
        ).toBeDefined();
        expect(mockRequestPayout).not.toHaveBeenCalled();
      });

      // Valid partial withdrawal
      fireEvent.change(amountInput, { target: { value: "500" } });
      fireEvent.change(notesInput, { target: { value: "First tranche" } });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(mockRequestPayout).toHaveBeenCalledWith("evt-test-101", {
          amountPaise: 50000,
          notes: "First tranche",
        });
      });
    });

    test("disables Withdraw Funds with clear helper hint when bank account is missing", async () => {
      currentFinanceResponse = {
        ...mockFinanceData,
        bankAccount: null,
      };
      render(<FinancePage />);

      await waitFor(() => {
        expect(mockGetFinance).toHaveBeenCalled();
      });

      const withdrawBtn = screen.getByTestId(
        "withdraw-funds-btn",
      ) as HTMLButtonElement;
      expect(withdrawBtn.disabled).toBe(true);
      expect(screen.getByTestId("withdraw-disabled-hint").textContent).toContain(
        "Configure a bank account",
      );
    });

    test("Orders & Refunds tab expands items and ManualRefundModal validates & submits refundOrder", async () => {
      render(<FinancePage />);

      await waitFor(() => {
        expect(screen.getByText("Jane Smith")).toBeDefined();
      });

      // Expand line items for ord-test-101
      fireEvent.click(screen.getByTestId("expand-order-ord-test-101"));
      expect(screen.getByText("Line Items (1)")).toBeDefined();

      // Open ManualRefundModal
      fireEvent.click(screen.getByTestId("refund-order-btn-ord-test-101"));

      const amountInput = await screen.findByTestId(
        "manual-refund-amount-input",
      );
      const reasonInput = screen.getByTestId("manual-refund-reason-input");
      const submitBtn = screen.getByTestId("manual-refund-submit-btn");

      // Missing reason -> validation error
      fireEvent.change(amountInput, { target: { value: "500" } });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(screen.getByText("Refund reason is required")).toBeDefined();
        expect(mockRefundOrder).not.toHaveBeenCalled();
      });

      // Valid partial refund
      fireEvent.change(reasonInput, { target: { value: "Event adjustment" } });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(mockRefundOrder).toHaveBeenCalledTimes(1);
        const callArgs = mockRefundOrder.mock.calls[0] as unknown[];
        expect(callArgs[0]).toBe("evt-test-101");
        expect(callArgs[1]).toBe("ord-test-101");
        expect(callArgs[2]).toBe(50000);
        expect(callArgs[3]).toBe("Event adjustment");
        expect(typeof callArgs[4]).toBe("string");
      });
    });

    test("Refund Requests tab approves & rejects requests via decideRefundRequest", async () => {
      render(<FinancePage />);

      await waitFor(() => {
        expect(screen.getByTestId("tab-refund-requests")).toBeDefined();
      });

      const refundRequestsTab = screen.getByTestId("tab-refund-requests");
      fireEvent.mouseDown(refundRequestsTab);
      fireEvent.click(refundRequestsTab);

      await waitFor(() => {
        expect(screen.getByTestId("approve-refund-req-rr-101")).toBeDefined();
      });

      // Approve flow
      fireEvent.click(screen.getByTestId("approve-refund-req-rr-101"));
      const noteInput = await screen.findByTestId(
        "refund-decision-note-input",
      );
      fireEvent.change(noteInput, { target: { value: "Approved by org" } });
      fireEvent.click(screen.getByTestId("confirm-refund-decision-btn"));

      await waitFor(() => {
        expect(mockDecideRefundRequest).toHaveBeenCalledWith(
          "evt-test-101",
          "rr-101",
          "approve",
          "Approved by org",
        );
      });

      // Reject flow
      fireEvent.click(screen.getByTestId("reject-refund-req-rr-101"));
      const confirmBtn = await screen.findByTestId(
        "confirm-refund-decision-btn",
      );
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(mockDecideRefundRequest).toHaveBeenCalledWith(
          "evt-test-101",
          "rr-101",
          "reject",
          undefined,
        );
      });
    });

    test("Withdrawals tab displays payout history and Export CSV triggers cleanly", async () => {
      render(<FinancePage />);

      await waitFor(() => {
        expect(screen.getByTestId("tab-withdrawals")).toBeDefined();
      });

      const withdrawalsTab = screen.getByTestId("tab-withdrawals");
      fireEvent.mouseDown(withdrawalsTab);
      fireEvent.click(withdrawalsTab);

      await waitFor(() => {
        expect(screen.getByText("UTR123456789")).toBeDefined();
        expect(screen.getByText(/HDFC Bank · ••••••••9012/)).toBeDefined();
      });

      fireEvent.click(screen.getByTestId("export-csv-btn"));
    });
  });
});
