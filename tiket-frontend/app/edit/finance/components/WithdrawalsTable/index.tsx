import { useState } from "react";
import type { PayoutRequest } from "@/types/commerce";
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
import { Input } from "@/components/ui/input";
import Dropdown from "@/components/Dropdown";
import { Search, Copy, Check, Landmark } from "lucide-react";
import { toast } from "sonner";
import styles from "./WithdrawalsTable.module.css";
import responsive from "@/components/ResponsiveTable/ResponsiveTable.module.css";

const WITHDRAWAL_STATUS_OPTIONS: { label: string; value: string }[] = [
  { label: "All Statuses", value: "all" },
  { label: "Requested", value: "requested" },
  { label: "Processing", value: "processing" },
  { label: "Paid", value: "paid" },
  { label: "Rejected", value: "rejected" },
];

export interface WithdrawalsTableProps {
  payouts: PayoutRequest[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: string;
  onStatusFilterChange: (s: string) => void;
}

function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    return new Date(dateStr).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

export default function WithdrawalsTable({
  payouts,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
}: WithdrawalsTableProps) {
  const [copiedUtr, setCopiedUtr] = useState<string | null>(null);

  const handleCopyUtr = (utr: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(utr);
      setCopiedUtr(utr);
      toast.success("UTR copied to clipboard");
      setTimeout(() => setCopiedUtr(null), 2000);
    }
  };

  const renderStatusBadge = (status: PayoutRequest["status"]) => {
    switch (status) {
      case "paid":
        return (
          <Badge variant="secondary" className={styles.badgeSuccess}>
            Paid
          </Badge>
        );
      case "processing":
        return (
          <Badge variant="secondary" className={styles.badgeInfo}>
            Processing
          </Badge>
        );
      case "rejected":
        return (
          <Badge variant="secondary" className={styles.badgeDanger}>
            Rejected
          </Badge>
        );
      case "requested":
      default:
        return (
          <Badge variant="secondary" className={styles.badgeWarning}>
            Requested
          </Badge>
        );
    }
  };

  return (
    <div className={styles.wrapper} data-testid="withdrawals-table">
      <div className={styles.toolbar}>
        <div className={styles.searchWrapper}>
          <Search size={14} className={styles.searchIcon} />
          <Input
            type="text"
            placeholder="Search bank, UTR, or notes..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className={styles.searchInput}
            data-testid="withdrawals-search-input"
          />
        </div>

        <div
          className={styles.statusFilter}
          role="group"
          aria-label="Filter withdrawal status"
          data-testid="withdrawals-status-filter"
        >
          <Dropdown<string>
            options={WITHDRAWAL_STATUS_OPTIONS}
            value={statusFilter}
            onChange={onStatusFilterChange}
            placeholder="All Statuses"
            btnWidth="100%"
            borderless
          />
        </div>
      </div>

      {payouts.length === 0 ? (
        <div className={styles.emptyState}>
          <Landmark size={24} className={styles.emptyIcon} />
          <span>No withdrawal requests found.</span>
        </div>
      ) : (
        <div className={`${styles.tableWrapper} scrollbar`}>
          <Table className={responsive.table}>
            <TableHeader className={responsive.head}>
              <TableRow className={styles.tableHeaderRow}>
                <TableHead className={styles.tableHead}>Amount</TableHead>
                <TableHead className={styles.tableHead}>Status</TableHead>
                <TableHead className={styles.tableHead}>
                  UTR / Reference
                </TableHead>
                <TableHead className={styles.tableHead}>Requested</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className={responsive.body}>
              {payouts.map((payout) => {
                const utr = payout.referenceNumber || null;
                const note = payout.failureReason || payout.notes || null;
                return (
                  <TableRow
                    key={payout.id}
                    className={`${styles.tableRow} ${responsive.row}`}
                  >
                    <TableCell
                      className={`${responsive.cell} ${responsive.cellTitle}`}
                    >
                      <div className={styles.amountStack}>
                        <span className={styles.amount}>
                          {formatMoney(payout.amountPaise)}
                        </span>
                        <span className={styles.bankMeta}>
                          {payout.bankSnapshot.bankName} ·{" "}
                          {payout.bankSnapshot.maskedAccountNumber}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell
                      className={responsive.cell}
                      data-label="Status"
                    >
                      <div className={styles.statusStack}>
                        {renderStatusBadge(payout.status)}
                        {note && (
                          <span className={styles.noteText} title={note}>
                            {note}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell
                      className={`${styles.refCell} ${responsive.cell}`}
                      data-label="UTR / Reference"
                    >
                      {utr ? (
                        <div className={styles.utrCell}>
                          <span>{utr}</span>
                          <button
                            type="button"
                            className={styles.copyBtn}
                            onClick={() => handleCopyUtr(utr)}
                            aria-label="Copy UTR number"
                            title="Copy UTR"
                            data-testid={`copy-utr-${payout.id}`}
                          >
                            {copiedUtr === utr ? (
                              <Check size={13} />
                            ) : (
                              <Copy size={13} />
                            )}
                          </button>
                        </div>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell
                      className={`${styles.dateCell} ${responsive.cell}`}
                      data-label="Requested"
                    >
                      <div className={styles.statusStack}>
                        <span>{formatDateTime(payout.createdAt)}</span>
                        {payout.processedAt && (
                          <span className={styles.noteText}>
                            Processed {formatDateTime(payout.processedAt)}
                          </span>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>      )}
    </div>
  );
}
