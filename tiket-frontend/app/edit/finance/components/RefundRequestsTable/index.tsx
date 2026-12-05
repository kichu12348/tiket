import { useState } from "react";
import type { RefundRequestItem } from "@/types/commerce";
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
import Modal from "@/components/Modal";
import { Search, Check, X, Inbox } from "lucide-react";
import styles from "./RefundRequestsTable.module.css";
import responsive from "@/components/ResponsiveTable/ResponsiveTable.module.css";

const REFUND_STATUS_OPTIONS: { label: string; value: string }[] = [
  { label: "All Statuses", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Approved", value: "approved" },
  { label: "Processed", value: "processed" },
  { label: "Rejected", value: "rejected" },
];

export interface RefundRequestsTableProps {
  requests: RefundRequestItem[];
  canManageRefunds: boolean;
  decidingRequestId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: string;
  onStatusFilterChange: (s: string) => void;
  onDecide: (
    refundRequestId: string,
    decision: "approve" | "reject",
    reason?: string,
  ) => Promise<boolean>;
}

interface PendingDecision {
  request: RefundRequestItem;
  decision: "approve" | "reject";
}

function formatDate(dateStr: string): string {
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

export default function RefundRequestsTable({
  requests,
  canManageRefunds,
  decidingRequestId,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  onDecide,
}: RefundRequestsTableProps) {
  const [pendingDecision, setPendingDecision] =
    useState<PendingDecision | null>(null);
  const [decisionNote, setDecisionNote] = useState<string>("");

  const openConfirmation = (
    req: RefundRequestItem,
    decision: "approve" | "reject",
  ) => {
    setDecisionNote("");
    setPendingDecision({ request: req, decision });
  };

  const closeConfirmation = () => {
    if (decidingRequestId) return;
    setPendingDecision(null);
    setDecisionNote("");
  };

  const handleConfirm = async () => {
    if (!pendingDecision) return;
    const ok = await onDecide(
      pendingDecision.request.id,
      pendingDecision.decision,
      decisionNote.trim() || undefined,
    );
    if (ok) {
      setPendingDecision(null);
      setDecisionNote("");
    }
  };

  const renderStatusBadge = (status: RefundRequestItem["status"]) => {
    switch (status) {
      case "pending":
        return (
          <Badge variant="secondary" className={styles.badgePending}>
            Pending
          </Badge>
        );
      case "approved":
        return (
          <Badge variant="secondary" className={styles.badgeInfo}>
            Approved
          </Badge>
        );
      case "processed":
        return (
          <Badge variant="secondary" className={styles.badgeSuccess}>
            Processed
          </Badge>
        );
      case "rejected":
        return (
          <Badge variant="secondary" className={styles.badgeDanger}>
            Rejected
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  return (
    <div className={styles.wrapper} data-testid="refund-requests-table">
      <div className={styles.toolbar}>
        <div className={styles.searchWrapper}>
          <Search size={14} className={styles.searchIcon} />
          <Input
            type="text"
            placeholder="Search attendee, tier, or reason..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className={styles.searchInput}
            data-testid="refund-requests-search-input"
          />
        </div>

        <div
          className={styles.statusFilter}
          role="group"
          aria-label="Filter refund request status"
          data-testid="refund-requests-status-filter"
        >
          <Dropdown<string>
            options={REFUND_STATUS_OPTIONS}
            value={statusFilter}
            onChange={onStatusFilterChange}
            placeholder="All Statuses"
            btnWidth="100%"
            borderless
          />
        </div>
      </div>

      {requests.length === 0 ? (
        <div className={styles.emptyState}>
          <Inbox size={24} className={styles.emptyIcon} />
          <span>No attendee refund requests found.</span>
        </div>
      ) : (
        <div className={`${styles.tableWrapper} scrollbar`}>
          <Table className={responsive.table}>
            <TableHeader className={responsive.head}>
              <TableRow className={styles.tableHeaderRow}>
                <TableHead className={styles.tableHead}>Attendee</TableHead>
                <TableHead className={styles.tableHead}>Amount</TableHead>
                <TableHead className={styles.tableHead}>Reason</TableHead>
                <TableHead className={styles.tableHead}>Status</TableHead>
                <TableHead className={styles.tableHead}>Requested</TableHead>
                <TableHead className={styles.tableHeadRight}>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className={responsive.body}>
              {requests.map((req) => {
                const isBusy = decidingRequestId === req.id;
                const isPending = req.status === "pending";
                return (
                  <TableRow
                    key={req.id}
                    className={`${styles.tableRow} ${responsive.row}`}
                  >
                    <TableCell
                      className={`${responsive.cell} ${responsive.cellTitle}`}
                    >
                      <div className={styles.buyerCell}>
                        <span className={styles.buyerName}>
                          {req.attendee.name}
                        </span>
                        <span className={styles.buyerEmail}>
                          {req.attendee.email}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell
                      className={`${styles.amountCell} ${responsive.cell}`}
                      data-label="Amount"
                    >
                      <div className={styles.amountStack}>
                        <span>{formatMoney(req.amountPaise)}</span>
                        <span className={styles.tierText}>
                          {req.ticketTypeName}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell
                      className={`${styles.reasonCell} ${responsive.cell} ${responsive.cellFull}`}
                      data-label="Reason"
                    >
                      <span title={req.reason || ""}>
                        {req.reason || "No reason provided"}
                      </span>
                    </TableCell>
                    <TableCell
                      className={responsive.cell}
                      data-label="Status"
                    >
                      {renderStatusBadge(req.status)}
                    </TableCell>
                    <TableCell
                      className={`${styles.dateCell} ${responsive.cell}`}
                      data-label="Requested"
                    >
                      {formatDate(req.createdAt)}
                    </TableCell>
                    <TableCell
                      className={`${styles.actionCell} ${responsive.cell} ${responsive.cellAction}`}
                    >
                      {isPending && canManageRefunds ? (
                        <div className={styles.actionButtons}>
                          <Button
                            type="button"
                            size="xs"
                            className={styles.approveBtn}
                            disabled={Boolean(decidingRequestId)}
                            onClick={() => openConfirmation(req, "approve")}
                            data-testid={`approve-refund-req-${req.id}`}
                          >
                            <Check size={12} />
                            <span>
                              {isBusy ? "Processing..." : "Approve & Refund"}
                            </span>
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="xs"
                            className={styles.rejectBtn}
                            disabled={Boolean(decidingRequestId)}
                            onClick={() => openConfirmation(req, "reject")}
                            data-testid={`reject-refund-req-${req.id}`}
                          >
                            <X size={12} />
                            <span>Reject</span>
                          </Button>
                        </div>
                      ) : (
                        <span className={styles.noAction}>—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <Modal
        isOpen={Boolean(pendingDecision)}
        onClose={closeConfirmation}
        title={
          pendingDecision?.decision === "approve"
            ? "Approve & Queue Razorpay Refund"
            : "Reject Refund Request"
        }
        width={440}
      >
        {pendingDecision && (
          <div className={styles.confirmBody}>
            <p className={styles.confirmMessage}>
              {pendingDecision.decision === "approve" ? (
                <>
                  This will void{" "}
                  <strong>{pendingDecision.request.attendee.name}</strong>&apos;s{" "}
                  <strong>{pendingDecision.request.ticketTypeName}</strong>{" "}
                  ticket and queue a Razorpay refund of{" "}
                  <strong>
                    {formatMoney(pendingDecision.request.amountPaise)}
                  </strong>
                  .
                </>
              ) : (
                <>
                  Reject{" "}
                  <strong>{pendingDecision.request.attendee.name}</strong>&apos;s
                  refund request for{" "}
                  <strong>
                    {formatMoney(pendingDecision.request.amountPaise)}
                  </strong>
                  ? Their ticket will remain active.
                </>
              )}
            </p>

            <div className={styles.confirmField}>
              <label
                htmlFor="refund-decision-note"
                className={styles.confirmLabel}
              >
                Organizer Note (Optional)
              </label>
              <Input
                id="refund-decision-note"
                type="text"
                placeholder="Optional note for audit trail"
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                disabled={Boolean(decidingRequestId)}
                data-testid="refund-decision-note-input"
              />
            </div>

            <div className={styles.confirmFooter}>
              <Button
                type="button"
                variant="secondary"
                className={styles.cancelBtn}
                onClick={closeConfirmation}
                disabled={Boolean(decidingRequestId)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className={
                  pendingDecision.decision === "approve"
                    ? styles.confirmApproveBtn
                    : styles.confirmRejectBtn
                }
                onClick={() => void handleConfirm()}
                disabled={Boolean(decidingRequestId)}
                data-testid="confirm-refund-decision-btn"
              >
                {decidingRequestId
                  ? "Submitting..."
                  : pendingDecision.decision === "approve"
                    ? "Confirm & Refund"
                    : "Confirm Reject"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
