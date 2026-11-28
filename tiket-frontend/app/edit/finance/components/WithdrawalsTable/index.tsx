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
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Search, Copy, Check, Landmark } from "lucide-react";
import { toast } from "sonner";
import styles from "./WithdrawalsTable.module.css";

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

        <Select value={statusFilter} onValueChange={onStatusFilterChange}>
          <SelectTrigger
            className={styles.statusSelectTrigger}
            aria-label="Filter withdrawal status"
            data-testid="withdrawals-status-filter"
          >
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="requested">Requested</SelectItem>
            <SelectItem value="processing">Processing</SelectItem>
            <SelectItem value="paid">Paid</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {payouts.length === 0 ? (
        <div className={styles.emptyState}>
          <Landmark size={24} className={styles.emptyIcon} />
          <span>No withdrawal requests found.</span>
        </div>
      ) : (
        <div className={`${styles.tableWrapper} scrollbar`}>
          <Table>
            <TableHeader>
              <TableRow className={styles.tableHeaderRow}>
                <TableHead className={styles.tableHead}>Amount</TableHead>
                <TableHead className={styles.tableHead}>Status</TableHead>
                <TableHead className={styles.tableHead}>
                  Bank Snapshot
                </TableHead>
                <TableHead className={styles.tableHead}>
                  UTR / Reference
                </TableHead>
                <TableHead className={styles.tableHead}>Notes</TableHead>
                <TableHead className={styles.tableHead}>Requested</TableHead>
                <TableHead className={styles.tableHead}>Processed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payouts.map((payout) => {
                const utr = payout.referenceNumber || null;
                return (
                  <TableRow key={payout.id} className={styles.tableRow}>
                    <TableCell className={styles.amountCell}>
                      {formatMoney(payout.amountPaise)}
                    </TableCell>
                    <TableCell>{renderStatusBadge(payout.status)}</TableCell>
                    <TableCell>
                      <div className={styles.bankCell}>
                        <span className={styles.bankName}>
                          {payout.bankSnapshot.bankName} ·{" "}
                          {payout.bankSnapshot.maskedAccountNumber}
                        </span>
                        <span className={styles.bankMeta}>
                          {payout.bankSnapshot.ifscCode}
                          {payout.bankSnapshot.upiId
                            ? ` · ${payout.bankSnapshot.upiId}`
                            : ""}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className={styles.fontMonoCell}>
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
                    <TableCell className={styles.notesCell}>
                      {payout.failureReason || payout.notes || "—"}
                    </TableCell>
                    <TableCell className={styles.dateCell}>
                      {formatDateTime(payout.createdAt)}
                    </TableCell>
                    <TableCell className={styles.dateCell}>
                      {formatDateTime(payout.processedAt)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
