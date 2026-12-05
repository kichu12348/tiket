import { Fragment, useState } from "react";
import type { OrderLedgerRow } from "@/hooks/useFinanceManagement";
import { formatMoney } from "@/lib/money";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Dropdown from "@/components/Dropdown";
import {
  Search,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Receipt,
} from "lucide-react";
import styles from "./OrdersLedgerTable.module.css";
import responsive from "@/components/ResponsiveTable/ResponsiveTable.module.css";

const ORDER_STATUS_OPTIONS: { label: string; value: string }[] = [
  { label: "All Statuses", value: "all" },
  { label: "Captured", value: "success" },
  { label: "Partially Refunded", value: "partially_refunded" },
  { label: "Refunded", value: "refunded" },
];

export interface OrdersLedgerTableProps {
  orders: OrderLedgerRow[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: string;
  onStatusFilterChange: (s: string) => void;
  onOpenRefundModal: (order: OrderLedgerRow) => void;
}

function formatDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

export default function OrdersLedgerTable({
  orders,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  onOpenRefundModal,
}: OrdersLedgerTableProps) {
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(
    () => new Set(),
  );

  const toggleExpand = (orderId: string) => {
    setExpandedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  const renderStatusBadge = (status: OrderLedgerRow["paymentStatus"]) => {
    switch (status) {
      case "success":
        return (
          <Badge variant="secondary" className={styles.badgeSuccess}>
            Captured
          </Badge>
        );
      case "partially_refunded":
        return (
          <Badge variant="secondary" className={styles.badgeWarning}>
            Partially Refunded
          </Badge>
        );
      case "refunded":
        return (
          <Badge variant="secondary" className={styles.badgeDanger}>
            Refunded
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  return (
    <div className={styles.wrapper} data-testid="orders-ledger-table">
      <div className={styles.toolbar}>
        <div className={styles.searchWrapper}>
          <Search size={14} className={styles.searchIcon} />
          <Input
            type="text"
            placeholder="Search buyer name, email, or order ID..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className={styles.searchInput}
            data-testid="orders-search-input"
          />
        </div>

        <div
          className={styles.statusFilter}
          role="group"
          aria-label="Filter order payment status"
          data-testid="orders-status-filter"
        >
          <Dropdown<string>
            options={ORDER_STATUS_OPTIONS}
            value={statusFilter}
            onChange={onStatusFilterChange}
            placeholder="All Statuses"
            btnWidth="100%"
            borderless
          />
        </div>
      </div>

      {orders.length === 0 ? (
        <div className={styles.emptyState}>
          <Receipt size={24} className={styles.emptyIcon} />
          <span>No paid orders match your filter criteria.</span>
        </div>
      ) : (
        <div className={`${styles.tableWrapper} scrollbar`}>
          <Table className={responsive.table}>
            <TableHeader className={responsive.head}>
              <TableRow className={styles.tableHeaderRow}>
                <TableHead className={styles.expandHead} />
                <TableHead className={styles.tableHead}>Attendee</TableHead>
                <TableHead className={styles.tableHead}>Ticket(s)</TableHead>
                <TableHead className={styles.tableHead}>Net</TableHead>
                <TableHead className={styles.tableHead}>Status</TableHead>
                <TableHead className={styles.tableHead}>Date</TableHead>
                <TableHead className={styles.tableHeadRight}>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className={responsive.body}>
              {orders.map((order) => {
                const isExpanded = expandedOrderIds.has(order.orderId);
                return (
                  <Fragment key={order.orderId}>
                    <TableRow
                      className={`${styles.tableRow} ${responsive.row}`}
                    >
                      <TableCell
                        className={`${styles.expandCell} ${responsive.cell} ${responsive.cellCorner}`}
                      >
                        <button
                          type="button"
                          className={styles.expandBtn}
                          onClick={() => toggleExpand(order.orderId)}
                          aria-label={
                            isExpanded
                              ? "Collapse order details"
                              : "Expand order details"
                          }
                          aria-expanded={isExpanded}
                          data-testid={`expand-order-${order.orderId}`}
                        >
                          {isExpanded ? (
                            <ChevronDown size={16} />
                          ) : (
                            <ChevronRight size={16} />
                          )}
                        </button>
                      </TableCell>
                      <TableCell
                        className={`${responsive.cell} ${responsive.cellTitle}`}
                      >
                        <div className={styles.buyerCell}>
                          <span className={styles.buyerName}>
                            {order.buyerName}
                          </span>
                          <span className={styles.buyerEmail}>
                            {order.buyerEmail}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell
                        className={responsive.cell}
                        data-label="Ticket(s)"
                      >
                        <Badge variant="secondary" className={styles.tierBadge}>
                          {order.ticketSummary}
                        </Badge>
                      </TableCell>
                      <TableCell
                        className={`${styles.amountCell} ${responsive.cell}`}
                        data-label="Net"
                      >
                        <div className={styles.amountStack}>
                          <span className={styles.netAmount}>
                            {formatMoney(order.netPaise)}
                          </span>
                          <span className={styles.paidAmount}>
                            Paid {formatMoney(order.grossPaise)}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell
                        className={responsive.cell}
                        data-label="Status"
                      >
                        {renderStatusBadge(order.paymentStatus)}
                      </TableCell>
                      <TableCell
                        className={`${styles.dateCell} ${responsive.cell}`}
                        data-label="Date"
                      >
                        {formatDate(order.createdAt)}
                      </TableCell>
                      <TableCell
                        className={`${styles.actionCell} ${responsive.cell} ${responsive.cellAction}`}
                      >
                        {order.canRefund ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="xs"
                            className={styles.refundBtn}
                            onClick={() => onOpenRefundModal(order)}
                            data-testid={`refund-order-btn-${order.orderId}`}
                          >
                            <RotateCcw size={12} />
                            <span>Refund</span>
                          </Button>
                        ) : (
                          <span className={styles.noAction}>—</span>
                        )}
                      </TableCell>
                    </TableRow>

                    {isExpanded && (
                      <TableRow
                        className={`${styles.expandedRow} ${responsive.expanded}`}
                      >
                        <TableCell
                          colSpan={7}
                          className={`${styles.expandedCell} ${responsive.cell}`}
                        >
                          <div className={styles.expandedContent}>
                            <dl className={styles.summaryGrid}>
                              <div className={styles.summaryItem}>
                                <dt>Order ID</dt>
                                <dd className={styles.orderId}>
                                  {order.orderId}
                                </dd>
                              </div>
                              <div className={styles.summaryItem}>
                                <dt>Platform fee</dt>
                                <dd>{formatMoney(order.platformFeePaise)}</dd>
                              </div>
                              <div className={styles.summaryItem}>
                                <dt>Refunded</dt>
                                <dd>
                                  {order.refundedPaise > 0
                                    ? formatMoney(order.refundedPaise)
                                    : "—"}
                                </dd>
                              </div>
                            </dl>

                            <div className={styles.subSection}>
                              <span className={styles.subTitle}>
                                Line Items ({order.items.length})
                              </span>
                              {order.items.length === 0 ? (
                                <span className={styles.subMuted}>
                                  No item breakdown available.
                                </span>
                              ) : (
                                <div className={styles.itemsList}>
                                  {order.items.map((item) => (
                                    <div
                                      key={item.id}
                                      className={styles.itemLine}
                                    >
                                      <span className={styles.itemName}>
                                        {item.name}
                                      </span>
                                      <span className={styles.itemMeta}>
                                        Unit {formatMoney(item.unitPricePaise)}{" "}
                                        · Disc{" "}
                                        {formatMoney(item.discountPaise)} · Fee{" "}
                                        {formatMoney(item.platformFeePaise)} ·
                                        Net{" "}
                                        {formatMoney(item.organizerNetPaise)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {order.refunds.length > 0 && (
                              <div className={styles.subSection}>
                                <span className={styles.subTitle}>
                                  Refund History ({order.refunds.length})
                                </span>
                                <div className={styles.itemsList}>
                                  {order.refunds.map((ref) => (
                                    <div
                                      key={ref.id}
                                      className={styles.itemLine}
                                    >
                                      <span className={styles.itemName}>
                                        {formatMoney(ref.amountPaise)} ·{" "}
                                        {ref.status}
                                      </span>
                                      <span className={styles.itemMeta}>
                                        {ref.reason}
                                        {ref.providerRefundId
                                          ? ` (${ref.providerRefundId})`
                                          : ""}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>      )}
    </div>
  );
}
