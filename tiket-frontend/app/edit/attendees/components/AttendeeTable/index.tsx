import { Check, ChevronLeft, ChevronRight, Users, X } from "lucide-react";
import type { AttendeeItem } from "@/types/attendee";
import responsive from "@/components/ResponsiveTable/ResponsiveTable.module.css";
import styles from "./AttendeeTable.module.css";

interface AttendeeTableProps {
  attendees: AttendeeItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  onPageChange: (newPage: number) => void;
  onToggleCheckIn: (ticketId: string) => void;
  onSelectAttendee: (ticketId: string) => void;
  onCancelTicket: (ticketId: string) => void;
  onDecide?: (orderId: string, decision: "approve" | "decline") => void;
  isLoading: boolean;
}

const STATUS_LABELS: Record<string, string> = {
  used: "Checked In",
  active: "Active",
  transferred: "Transferred",
  refunded: "Refunded",
  pending_approval: "Pending Approval",
  cancelled: "Cancelled",
};

function formatRegistered(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function AttendeeTable({
  attendees,
  total,
  page,
  limit,
  totalPages,
  onPageChange,
  onToggleCheckIn,
  onSelectAttendee,
  onDecide,
  isLoading,
}: AttendeeTableProps) {
  if (!isLoading && attendees.length === 0) {
    return (
      <div className={styles.emptyContainer}>
        <Users size={28} className={styles.emptyIcon} />
        <h3 className={styles.emptyTitle}>No attendees found</h3>
        <p className={styles.emptySubtitle}>
          Nothing matches your search or filters.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.tableCard}>
      <div className={styles.tableResponsive}>
        <table className={`${styles.table} ${responsive.table}`}>
          <thead className={responsive.head}>
            <tr>
              <th>Attendee</th>
              <th>Ticket</th>
              <th>Status</th>
              <th className={styles.alignRight}>Action</th>
            </tr>
          </thead>
          <tbody className={responsive.body}>
            {attendees.map((item) => {
              const isCheckedIn = item.status === "used";
              const isPending = item.status === "pending_approval";
              const isClosed =
                item.status === "cancelled" || item.status === "refunded";

              return (
                <tr key={item.id} className={`${styles.row} ${responsive.row}`}>
                  <td className={`${responsive.cell} ${responsive.cellTitle}`}>
                    <button
                      type="button"
                      className={styles.attendeeBtn}
                      onClick={() => onSelectAttendee(item.id)}
                    >
                      <span className={styles.name}>{item.user.name}</span>
                      <span className={styles.email}>{item.user.email}</span>
                    </button>
                  </td>

                  <td className={responsive.cell} data-label="Ticket">
                    <div className={styles.ticketCell}>
                      <span className={styles.typeName}>
                        {item.ticketType.name}
                      </span>
                      <span className={styles.dateText}>
                        {formatRegistered(item.createdAt)}
                      </span>
                    </div>
                  </td>

                  <td className={responsive.cell} data-label="Status">
                    <span
                      className={styles.statusBadge}
                      data-status={item.status}
                    >
                      {STATUS_LABELS[item.status] ?? item.status}
                    </span>
                  </td>

                  <td
                    className={`${styles.alignRight} ${responsive.cell} ${responsive.cellAction}`}
                  >
                    <div className={styles.actionsGroup}>
                      {isPending && onDecide ? (
                        <>
                          <button
                            onClick={() => onDecide(item.order.id, "decline")}
                            className={styles.declineBtn}
                            title="Decline Registration"
                            aria-label="Decline Registration"
                          >
                            <X size={14} />
                            <span>Decline</span>
                          </button>
                          <button
                            onClick={() => onDecide(item.order.id, "approve")}
                            className={styles.approveBtn}
                            title="Approve Registration"
                            aria-label="Approve Registration"
                          >
                            <Check size={14} />
                            <span>Approve</span>
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => onToggleCheckIn(item.id)}
                          disabled={isClosed || isPending}
                          className={
                            isCheckedIn ? styles.undoBtn : styles.checkInBtn
                          }
                        >
                          {isCheckedIn ? "Undo" : "Check In"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className={styles.pagination}>
          <span className={styles.paginationText}>
            {(page - 1) * limit + 1}–{Math.min(page * limit, total)} of {total}
          </span>
          <div className={styles.paginationBtns}>
            <button
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1}
              className={styles.pageBtn}
              aria-label="Previous Page"
            >
              <ChevronLeft size={18} />
            </button>
            <span className={styles.currentPageText}>
              {page} / {totalPages}
            </span>
            <button
              onClick={() => onPageChange(page + 1)}
              disabled={page >= totalPages}
              className={styles.pageBtn}
              aria-label="Next Page"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
