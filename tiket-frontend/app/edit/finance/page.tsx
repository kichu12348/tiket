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
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  CircleDollarSign,
  Wallet,
  TrendingUp,
  Receipt,
  RotateCcw,
  Download,
  ArrowUpRight,
} from "lucide-react";
import BankAccountCard from "@/app/edit/finance/components/BankAccountCard";
import BankAccountModal from "@/app/edit/finance/components/BankAccountModal";
import FinanceCharts from "@/app/edit/finance/components/FinanceCharts";
import OrdersLedgerTable from "@/app/edit/finance/components/OrdersLedgerTable";
import RefundRequestsTable from "@/app/edit/finance/components/RefundRequestsTable";
import WithdrawalsTable from "@/app/edit/finance/components/WithdrawalsTable";
import WithdrawModal from "@/app/edit/finance/components/WithdrawModal";
import ManualRefundModal from "@/app/edit/finance/components/ManualRefundModal";
import styles from "@/app/edit/finance/FinancePage.module.css";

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
    isLiveConnected,
    refresh,
    saveBankAccount,
    exportCsv,
  } = useFinanceManagement(eventId);

  const isWithdrawDisabled =
    !bankAccount || summary.availableToWithdrawPaise <= 0;
  const withdrawDisabledReason = !bankAccount
    ? "Configure a bank account before withdrawing funds"
    : summary.availableToWithdrawPaise <= 0
      ? "No available balance to withdraw"
      : undefined;

  const refundsAndFeesPaise =
    summary.totalRefundedPaise + summary.platformFeesPaise;

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerContent}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>Finance & Payouts</h1>
            {isLiveConnected && (
              <span className={styles.liveBadge}>
                <span className={styles.liveDot} />
                Live Sync
              </span>
            )}
          </div>
          <p className={styles.subtitle}>
            Custodial ledger of ticket revenue, refunds, and bank withdrawals.
          </p>
        </div>

        <div className={styles.headerActionsGroup}>
          <div className={styles.headerActions}>
            <Select
              value={dateRangeFilter}
              onValueChange={(val) =>
                setDateRangeFilter(val as DateRangeOption)
              }
            >
              <SelectTrigger
                className={styles.dateFilterTrigger}
                aria-label="Filter date range"
                data-testid="finance-date-range-select"
              >
                <SelectValue placeholder="Date range" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7d">Last 7 Days</SelectItem>
                <SelectItem value="30d">Last 30 Days</SelectItem>
                <SelectItem value="all">All Time</SelectItem>
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="secondary"
              onClick={() => void refresh()}
              disabled={isLoading}
              className={styles.actionButton}
              aria-label="Refresh financial data"
              data-testid="refresh-finance-btn"
            >
              <RotateCcw
                size={14}
                className={isLoading ? styles.spinning : ""}
              />
              <span>Refresh</span>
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
              <span>Export CSV</span>
            </Button>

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
          </div>
          {withdrawDisabledReason && (
            <span
              className={styles.withdrawHint}
              data-testid="withdraw-disabled-hint"
            >
              {withdrawDisabledReason}
            </span>
          )}
        </div>
      </div>

      {/* 4-Card KPI Telemetry Grid */}
      <div className={styles.metricsGrid} data-testid="kpi-metrics-grid">
        {/* 1. Gross Sales */}
        <Card className={styles.metricCard}>
          <div className={styles.metricHeader}>
            <span className={styles.metricLabel}>Gross Sales</span>
            <TrendingUp size={18} className={styles.metricIcon} />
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

        {/* 2. Net Earnings */}
        <Card className={styles.metricCard}>
          <div className={styles.metricHeader}>
            <span className={styles.metricLabel}>Net Earnings</span>
            <CircleDollarSign size={18} className={styles.metricIcon} />
          </div>
          <span className={styles.metricValue}>
            {formatMoney(summary.netEarningsPaise)}
          </span>
          <span className={styles.metricDesc}>
            After platform fees, taxes ({formatMoney(summary.taxesPaise)}), and
            processed refunds
          </span>
        </Card>

        {/* 3. Refunds & Fees */}
        <Card className={styles.metricCard}>
          <div className={styles.metricHeader}>
            <span className={styles.metricLabel}>Refunds & Fees</span>
            <Receipt size={18} className={styles.metricIcon} />
          </div>
          <span className={styles.metricValue}>
            {formatMoney(refundsAndFeesPaise)}
          </span>
          <span className={styles.metricDesc}>
            Refunded {formatMoney(summary.totalRefundedPaise)} · Platform fees{" "}
            {formatMoney(summary.platformFeesPaise)}
          </span>
        </Card>

        {/* 4. Available to Withdraw */}
        <Card className={styles.metricCard}>
          <div className={styles.metricHeader}>
            <span className={styles.metricLabel}>Available to Withdraw</span>
            <Wallet size={18} className={styles.metricIcon} />
          </div>
          <span className={styles.metricValue}>
            {formatMoney(summary.availableToWithdrawPaise)}
          </span>
          <span className={styles.metricDesc}>
            Withdrawn or pending: {formatMoney(summary.withdrawnOrPendingPaise)}
          </span>
        </Card>
      </div>

      {/* Main Content Grid */}
      <div className={styles.mainGrid}>
        <BankAccountCard
          eventId={eventId}
          bankAccount={bankAccount}
          onOpenModal={openBankModal}
        />

        <FinanceCharts
          dailyRevenueSeries={dailyRevenueSeries}
          revenueByTier={revenueByTier}
          grossRevenuePaise={summary.grossSalesPaise}
          netOrganizerRevenuePaise={summary.netEarningsPaise}
          platformFeesPaise={summary.platformFeesPaise}
          totalDiscountsPaise={summary.totalDiscountsPaise}
        />

        {/* Unified Custodial Ledger Tabs */}
        <Card className={styles.ledgerCard} data-testid="finance-ledger-card">
          <div className={styles.ledgerHeader}>
            <h2 className={styles.ledgerTitle}>Financial Ledger</h2>
            <p className={styles.ledgerSubtitle}>
              Manage paid orders, attendee refund requests, and withdrawal
              payouts.
            </p>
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
                <span>Orders & Refunds</span>
                <Badge variant="secondary" className={styles.countBadge}>
                  {allOrdersCount}
                </Badge>
              </TabsTrigger>

              <TabsTrigger
                value="refund_requests"
                className={styles.tabsTrigger}
                data-testid="tab-refund-requests"
              >
                <span>Refund Requests</span>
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
