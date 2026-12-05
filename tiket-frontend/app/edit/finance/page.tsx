import { useParams } from "@tanstack/react-router";
import {
  useFinanceManagement,
  type DateRangeOption,
  type LedgerTabOption,
} from "@/hooks/useFinanceManagement";
import { formatMoney } from "@/lib/money";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Dropdown from "@/components/Dropdown";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  CircleDollarSign,
  Wallet,
  TrendingUp,
  RotateCcw,
  Download,
  ArrowUpRight,
} from "lucide-react";
import { useEventFees } from "@/hooks/useEventFees";
import BankAccountCard from "@/app/edit/finance/components/BankAccountCard";
import FeesCard from "@/app/edit/finance/components/FeesCard";
import BankAccountModal from "@/app/edit/finance/components/BankAccountModal";
import FinanceCharts from "@/app/edit/finance/components/FinanceCharts";
import OrdersLedgerTable from "@/app/edit/finance/components/OrdersLedgerTable";
import RefundRequestsTable from "@/app/edit/finance/components/RefundRequestsTable";
import WithdrawalsTable from "@/app/edit/finance/components/WithdrawalsTable";
import WithdrawModal from "@/app/edit/finance/components/WithdrawModal";
import ManualRefundModal from "@/app/edit/finance/components/ManualRefundModal";
import styles from "@/app/edit/finance/FinancePage.module.css";

const DATE_RANGE_OPTIONS: { label: string; value: DateRangeOption }[] = [
  { label: "Last 7 Days", value: "7d" },
  { label: "Last 30 Days", value: "30d" },
  { label: "All Time", value: "all" },
];

export default function FinancePage() {
  const routeParams = useParams({ strict: false });
  const eventId = (routeParams?.eventId as string) || "";

  const {
    summary,
    bankAccount,
    revenueByTier,
    dailyRevenueSeries,
    orders,
    refundRequests,
    payouts,
    allOrdersCount,
    pendingRefundRequestsCount,
    allPayoutsCount,
    canManageRefunds,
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
    refresh,
    saveBankAccount,
    exportCsv,
  } = useFinanceManagement(eventId);

  const fees = useEventFees();

  const isWithdrawDisabled =
    !bankAccount || summary.availableToWithdrawPaise <= 0;
  const withdrawDisabledReason = !bankAccount
    ? "Configure a bank account before withdrawing funds"
    : summary.availableToWithdrawPaise <= 0
      ? "No available balance to withdraw"
      : undefined;

  const netBreakdown = [
    `${formatMoney(summary.platformFeesPaise + summary.gatewayFeesPaise)} fees`,
    summary.taxesPaise > 0 ? `${formatMoney(summary.taxesPaise)} taxes` : null,
    `${formatMoney(summary.totalRefundedPaise)} refunded`,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerContent}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>Finance & Payouts</h1>
          </div>
          <p className={styles.subtitle}>
            Revenue, refunds and payouts for this event.
          </p>
        </div>

        <div className={styles.headerActions}>
          <div
            className={styles.dateFilter}
            role="group"
            aria-label="Filter date range"
            data-testid="finance-date-range-select"
          >
            <Dropdown<DateRangeOption>
              options={DATE_RANGE_OPTIONS}
              value={dateRangeFilter}
              onChange={setDateRangeFilter}
              placeholder="Date range"
              btnWidth="maxContent"
              borderless
            />
          </div>

          <Button
            type="button"
            variant="secondary"
            onClick={() => void refresh()}
            disabled={isLoading}
            className={styles.actionButton}
            aria-label="Refresh financial data"
            data-testid="refresh-finance-btn"
          >
            <RotateCcw size={14} className={isLoading ? styles.spinning : ""} />
            <span className={styles.actionLabel}>Refresh</span>
          </Button>

          <Button
            type="button"
            variant="secondary"
            onClick={exportCsv}
            className={styles.actionButton}
            aria-label="Export paid orders and earnings summary to CSV"
            data-testid="export-csv-btn"
          >
            <Download size={14} />
            <span className={styles.actionLabel}>Export CSV</span>
          </Button>
        </div>
      </div>
      {/* Balance, payout account, key earnings */}
      <div className={styles.metricsGrid} data-testid="kpi-metrics-grid">
        <Card className={styles.heroCard}>
          <div className={styles.heroMain}>
            <div className={styles.metricHeader}>
              <span className={styles.heroIcon}>
                <Wallet size={18} />
              </span>
              <span className={styles.metricLabel}>Available to Withdraw</span>
            </div>
            <span className={styles.heroValue}>
              {formatMoney(summary.availableToWithdrawPaise)}
            </span>
            <span className={styles.metricDesc}>
              Withdrawn or pending:{" "}
              {formatMoney(summary.withdrawnOrPendingPaise)}
            </span>
          </div>

          <div className={styles.heroAction}>
            <Button
              type="button"
              onClick={openWithdrawModal}
              disabled={isWithdrawDisabled}
              title={withdrawDisabledReason}
              className={styles.primaryActionButton}
              data-testid="withdraw-funds-btn"
            >
              <ArrowUpRight size={15} />
              <span>Withdraw Funds</span>
            </Button>
            {withdrawDisabledReason && (
              <span
                className={styles.withdrawHint}
                data-testid="withdraw-disabled-hint"
              >
                {withdrawDisabledReason}
              </span>
            )}
          </div>
        </Card>

        <div className={styles.bankSlot}>
          <BankAccountCard
            eventId={eventId}
            bankAccount={bankAccount}
            onOpenModal={openBankModal}
          />
        </div>

        <Card className={styles.metricCard}>
          <div className={styles.metricHeader}>
            <span className={styles.metricLabel}>Net Earnings</span>
            <CircleDollarSign size={16} className={styles.metricIcon} />
          </div>
          <span className={styles.metricValue}>
            {formatMoney(summary.netEarningsPaise)}
          </span>
          <span className={styles.metricDesc}>After {netBreakdown}</span>
        </Card>

        <Card className={styles.metricCard}>
          <div className={styles.metricHeader}>
            <span className={styles.metricLabel}>Gross Sales</span>
            <TrendingUp size={16} className={styles.metricIcon} />
          </div>
          <span className={styles.metricValue}>
            {formatMoney(summary.grossSalesPaise)}
          </span>
          <span className={styles.metricDesc}>
            {summary.paidOrdersCount.toLocaleString()} paid{" "}
            {summary.paidOrdersCount === 1 ? "order" : "orders"} · Discounts{" "}
            {formatMoney(summary.totalDiscountsPaise)}
          </span>
        </Card>

        <FeesCard
          platformFeesPaise={summary.platformFeesPaise}
          gatewayFeesPaise={summary.gatewayFeesPaise}
          grossSalesPaise={summary.grossSalesPaise}
          fees={fees}
        />
      </div>

      <div className={styles.mainGrid}>
        <FinanceCharts
          dailyRevenueSeries={dailyRevenueSeries}
          revenueByTier={revenueByTier}
        />
        {/* Unified Custodial Ledger Tabs */}
        <Card className={styles.ledgerCard} data-testid="finance-ledger-card">
          <div className={styles.ledgerHeader}>
            <h2 className={styles.ledgerTitle}>Transactions</h2>
          </div>

          <Tabs
            value={ledgerTab}
            onValueChange={(val) => setLedgerTab(val as LedgerTabOption)}
            className={styles.tabsRoot}
          >
            <TabsList className={styles.tabsList}>
              <TabsTrigger
                value="orders"
                className={styles.tabsTrigger}
                data-testid="tab-orders-ledger"
              >
                <span>Orders</span>
                <Badge variant="secondary" className={styles.countBadge}>
                  {allOrdersCount}
                </Badge>
              </TabsTrigger>

              <TabsTrigger
                value="refund_requests"
                className={styles.tabsTrigger}
                data-testid="tab-refund-requests"
              >
                <span className={styles.labelFull}>Refund Requests</span>
                <span className={styles.labelShort}>Refunds</span>
                {pendingRefundRequestsCount > 0 && (
                  <Badge
                    variant="secondary"
                    className={styles.pendingCountBadge}
                    data-testid="pending-refund-requests-badge"
                  >
                    {pendingRefundRequestsCount}
                  </Badge>
                )}
              </TabsTrigger>

              <TabsTrigger
                value="withdrawals"
                className={styles.tabsTrigger}
                data-testid="tab-withdrawals"
              >
                <span>Withdrawals</span>
                <Badge variant="secondary" className={styles.countBadge}>
                  {allPayoutsCount}
                </Badge>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="orders" className={styles.tabContent}>
              <OrdersLedgerTable
                orders={orders}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                statusFilter={statusFilter}
                onStatusFilterChange={setStatusFilter}
                onOpenRefundModal={openRefundModal}
              />
            </TabsContent>

            <TabsContent value="refund_requests" className={styles.tabContent}>
              <RefundRequestsTable
                requests={refundRequests}
                canManageRefunds={canManageRefunds}
                decidingRequestId={decidingRequestId}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                statusFilter={statusFilter}
                onStatusFilterChange={setStatusFilter}
                onDecide={decideRefundRequest}
              />
            </TabsContent>

            <TabsContent value="withdrawals" className={styles.tabContent}>
              <WithdrawalsTable
                payouts={payouts}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                statusFilter={statusFilter}
                onStatusFilterChange={setStatusFilter}
              />
            </TabsContent>
          </Tabs>
        </Card>
      </div>

      <BankAccountModal
        isOpen={isBankModalOpen}
        initialAccount={bankAccount}
        isSubmitting={isSavingBank}
        onClose={closeBankModal}
        onSave={saveBankAccount}
      />

      <WithdrawModal
        isOpen={isWithdrawModalOpen}
        availableToWithdrawPaise={summary.availableToWithdrawPaise}
        bankAccount={bankAccount}
        isSubmitting={isSubmittingWithdrawal}
        onClose={closeWithdrawModal}
        onSubmit={submitWithdrawal}
      />

      <ManualRefundModal
        order={refundTargetOrder}
        isSubmitting={isIssuingRefund}
        onClose={closeRefundModal}
        onSubmit={issueRefund}
      />
    </div>
  );
}
