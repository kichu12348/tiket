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
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Search,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Receipt,
} from "lucide-react";
import styles from "./OrdersLedgerTable.module.css";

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

        <Select value={statusFilter} onValueChange={onStatusFilterChange}>
          <SelectTrigger
            className={styles.statusSelectTrigger}
            aria-label="Filter order payment status"
            data-testid="orders-status-filter"
          >
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="success">Captured</SelectItem>
            <SelectItem value="partially_refunded">
              Partially Refunded
            </SelectItem>
            <SelectItem value="refunded">Refunded</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {orders.length === 0 ? (
        <div className={styles.emptyState}>
          <Receipt size={24} className={styles.emptyIcon} />
          <span>No paid orders match your filter criteria.</span>
        </div>
      ) : (
        <div className={`${styles.tableWrapper} scrollbar`}>
          <Table>
            <TableHeader>
              <TableRow className={styles.tableHeaderRow}>
                <TableHead className={styles.expandHead} />
                <TableHead className={styles.tableHead}>Order ID</TableHead>
                <TableHead className={styles.tableHead}>Attendee</TableHead>
                <TableHead className={styles.tableHead}>Ticket(s)</TableHead>
                <TableHead className={styles.tableHead}>Gross</TableHead>
                <TableHead className={styles.tableHead}>Platform Fee</TableHead>
                <TableHead className={styles.tableHead}>Net</TableHead>
                <TableHead className={styles.tableHead}>Refunded</TableHead>
                <TableHead className={styles.tableHead}>Status</TableHead>
                <TableHead className={styles.tableHead}>Date</TableHead>
                <TableHead className={styles.tableHeadRight}>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((order) => {
                const isExpanded = expandedOrderIds.has(order.orderId);
                return (
                  <Fragment key={order.orderId}>
                    <TableRow className={styles.tableRow}>
                      <TableCell className={styles.expandCell}>
                        <button
                          type="button"
                          className={styles.expandBtn}
                          onClick={() => toggleExpand(order.orderId)}
                          aria-label={
                            isExpanded
                              ? "Collapse order items"
                              : "Expand order items"
                          }
                          aria-expanded={isExpanded}
                          data-testid={`expand-order-${order.orderId}`}
                        >
                          {isExpanded ? (
                            <ChevronDown size={14} />
                          ) : (
                            <ChevronRight size={14} />
                          )}
                        </button>
                      </TableCell>
                      <TableCell className={styles.fontMonoCell}>
                        <span title={order.orderId}>
                          {order.orderId.slice(0, 8)}...
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className={styles.buyerCell}>
                          <span className={styles.buyerName}>
                            {order.buyerName}
                          </span>
                          <span className={styles.buyerEmail}>
                            {order.buyerEmail}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary" className={styles.tierBadge}>
                          {order.ticketSummary}
                        </Badge>
                      </TableCell>
                      <TableCell className={styles.amountCell}>
                        {formatMoney(order.grossPaise)}
                      </TableCell>
                      <TableCell className={styles.mutedAmountCell}>
                        {formatMoney(order.platformFeePaise)}
                      </TableCell>
                      <TableCell className={styles.netAmountCell}>
                        {formatMoney(order.netPaise)}
                      </TableCell>
                      <TableCell className={styles.refundedCell}>
                        {order.refundedPaise > 0
                          ? formatMoney(order.refundedPaise)
                          : "—"}
                      </TableCell>
                      <TableCell>
                        {renderStatusBadge(order.paymentStatus)}
                      </TableCell>
                      <TableCell className={styles.dateCell}>
                        {formatDate(order.createdAt)}
                      </TableCell>
                      <TableCell className={styles.actionCell}>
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
                      <TableRow className={styles.expandedRow}>
                        <TableCell colSpan={11} className={styles.expandedCell}>
                          <div className={styles.expandedContent}>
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
        </div>
      )}
    </div>
  );
}
