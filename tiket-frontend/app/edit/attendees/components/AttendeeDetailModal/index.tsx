import { useFileDownload } from "@/hooks/useFileDownload";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink, ChevronDown, Download, Ban } from "lucide-react";
import Modal from "@/components/Modal";
import ResponseAnswer from "@/components/ResponseAnswer";
import Dropdown from "@/components/Dropdown";
import { Checkbox } from "@/components/ui/checkbox";
import type {
  AttendeeDetailResponse,
  FormResponseItem,
} from "@/types/attendee";
import { getAttendeeFormResponses } from "@/api/attendees";
import { createBlacklistEntry, refundOrder } from "@/api/commerce";
import { useEventStore } from "@/store/useEventStore";
import { getErrorMessage } from "@/lib/errors";
import { toast } from "sonner";
import styles from "./AttendeeDetailModal.module.css";

const BLOCK_SCOPE_OPTIONS: {
  label: string;
  value: "event" | "organization";
}[] = [
  { label: "This event only", value: "event" },
  { label: "All events (organization-wide)", value: "organization" },
];

interface AttendeeDetailModalProps {
  eventId: string;
  detail: AttendeeDetailResponse | null;
  isLoading: boolean;
  onClose: () => void;
  onToggleCheckIn: (ticketId: string) => void;
  onCancelTicket: (ticketId: string) => void;
  onDecide?: (orderId: string, decision: "approve" | "decline") => void;
}

export default function AttendeeDetailModal({
  eventId,
  detail,
  isLoading,
  onClose,
  onToggleCheckIn,
  onCancelTicket,
  onDecide,
}: AttendeeDetailModalProps) {
  const isOpen = !!detail || isLoading;

  const [isResponsesExpanded, setIsResponsesExpanded] = useState(false);
  const downloadFile = useFileDownload();
  const [formResponses, setFormResponses] = useState<FormResponseItem[] | null>(
    null,
  );
  const [isLoadingResponses, setIsLoadingResponses] = useState(false);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);
  const [blockScope, setBlockScope] = useState<"event" | "organization">(
    "event",
  );
  const [cancelExisting, setCancelExisting] = useState(true);
  const [blockReason, setBlockReason] = useState("");
  const [isBlocking, setIsBlocking] = useState(false);
  const [isRefunding, setIsRefunding] = useState(false);

  const storeEvent = useEventStore((state) => state.event);
  const priceNum = detail ? Number(detail.attendee.ticketType.price || 0) : 0;
  const isPaidTicket = priceNum > 0;
  const ticketPricePaise = Math.round(priceNum * 100);

  const allowRefunds = Boolean(
    (
      detail?.attendee.ticketType as
        | { id: string; name: string; price: string; allowRefunds?: boolean }
        | undefined
    )?.allowRefunds,
  );
  const eventStartDate = storeEvent?.startDate;
  const isBeforeStart =
    !eventStartDate || new Date() < new Date(eventStartDate);
  const isEligibleForRefund = isPaidTicket && allowRefunds && isBeforeStart;

  let refundUnavailableReason = "";
  if (isPaidTicket) {
    if (!allowRefunds) {
      refundUnavailableReason = "Refunds not enabled for ticket tier";
    } else if (!isBeforeStart) {
      refundUnavailableReason = "Automated refunds disabled after event starts";
    }
  }

  const handleRefundTicket = async () => {
    if (!detail || !isEligibleForRefund || isRefunding) return;
    try {
      setIsRefunding(true);
      await refundOrder(
        eventId,
        detail.attendee.order.id,
        ticketPricePaise,
        "Organizer dashboard refund",
        `ref_${Date.now()}_${detail.attendee.id}`,
      );
      toast.success("Ticket refunded successfully.");
      onCancelTicket(detail.attendee.id);
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to refund ticket.");
    } finally {
      setIsRefunding(false);
    }
  };

  const handleBlockAttendee = async () => {
    if (!detail) return;
    try {
      setIsBlocking(true);
      await createBlacklistEntry(eventId, {
        targetUserId: detail.attendee.user.id,
        scope: blockScope,
        reason: blockReason.trim() || undefined,
        cancelExistingTickets: cancelExisting,
      });
      toast.success("Attendee blocked successfully.");
      if (cancelExisting) {
        onCancelTicket(detail.attendee.id);
      }
      setShowBlockConfirm(false);
      onClose();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err) || "Failed to block attendee.");
    } finally {
      setIsBlocking(false);
    }
  };

  const handleToggleFormResponses = async () => {
    if (!detail) return;
    const nextState = !isResponsesExpanded;
    setIsResponsesExpanded(nextState);

    // Lazy load if expanding for the first time
    if (nextState && formResponses === null) {
      try {
        setIsLoadingResponses(true);
        const res = await getAttendeeFormResponses(eventId, detail.attendee.id);
        setFormResponses(res.responses);
      } catch {
        toast.error("Failed to load registration answers.");
      } finally {
        setIsLoadingResponses(false);
      }
    }
  };

  const handleModalClose = () => {
    setShowBlockConfirm(false);
    setBlockReason("");
    onClose();
  };

  const status = detail?.attendee.status ?? "";
  const isClosed = status === "cancelled" || status === "refunded";
  const isPending = status === "pending_approval";
  const isCheckedIn = status === "used";

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleModalClose}
      title="Attendee Details"
      width={500}
      className={styles.shell}
      headerClassName={styles.header}
      withoutPadding
    >
      {isLoading || !detail ? (
        <div className={styles.body}>
          <div className={`${styles.skeleton} ${styles.skeletonLine}`} />
          <div className={`${styles.skeleton} ${styles.skeletonBlock}`} />
        </div>
      ) : (
        <>
          <div className={`${styles.body} scrollbar`}>
            <div className={styles.person}>
              <div className={styles.personText}>
                <h3 className={styles.name}>{detail.attendee.user.name}</h3>
                <span className={styles.email}>
                  {detail.attendee.user.email}
                </span>
              </div>
              <span className={styles.statusBadge} data-status={status}>
                {isCheckedIn ? "Checked In" : status.replace("_", " ")}
              </span>
            </div>

            <dl className={styles.facts}>
              <div className={styles.fact}>
                <dt>Ticket</dt>
                <dd>{detail.attendee.ticketType.name}</dd>
              </div>
              <div className={styles.fact}>
                <dt>Paid</dt>
                <dd>
                  {isPaidTicket
                    ? `₹${detail.attendee.ticketType.price}`
                    : "Free"}
                </dd>
              </div>
              <div className={styles.fact}>
                <dt>Registered</dt>
                <dd>
                  {new Date(detail.attendee.createdAt).toLocaleDateString(
                    undefined,
                    { month: "short", day: "numeric", year: "numeric" },
                  )}
                </dd>
              </div>
            </dl>

            <div className={styles.section}>
              <button
                type="button"
                onClick={handleToggleFormResponses}
                className={styles.accordionBtn}
                aria-expanded={isResponsesExpanded}
              >
                <span>Registration Form Answers</span>
                <ChevronDown
                  size={16}
                  className={
                    isResponsesExpanded ? styles.chevronOpen : styles.chevron
                  }
                />
              </button>

              {isResponsesExpanded &&
                (isLoadingResponses ? (
                  <div
                    className={`${styles.skeleton} ${styles.skeletonBlock}`}
                  />
                ) : formResponses && formResponses.length > 0 ? (
                  <div className={styles.responseList}>
                    {formResponses.map((resp, idx) => {
                      const { value } = resp;
                      const fileKey =
                        typeof value === "string" && value.startsWith("file:")
                          ? value
                          : null;
                      return (
                        <div key={idx} className={styles.responseItem}>
                          <span className={styles.responseLabel}>
                            {resp.label}
                          </span>
                          <div className={styles.responseValue}>
                            {fileKey ? (
                              <button
                                type="button"
                                onClick={() => downloadFile(fileKey)}
                                className={styles.fileLink}
                              >
                                <Download size={13} />
                                <span>Download file</span>
                              </button>
                            ) : (
                              <ResponseAnswer
                                value={value}
                                emptyLabel="(No answer provided)"
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <span className={styles.muted}>
                    No custom form responses for this ticket.
                  </span>
                ))}
            </div>

            {detail.checkIns && detail.checkIns.length > 0 && (
              <div className={styles.section}>
                <h4 className={styles.sectionTitle}>
                  Check-ins ({detail.checkIns.length})
                </h4>
                <div className={styles.logList}>
                  {detail.checkIns.map((ci, idx) => (
                    <div key={ci.id} className={styles.logItem}>
                      <span>
                        #{detail.checkIns.length - idx}{" "}
                        {new Date(ci.checkedInAt).toLocaleString(undefined, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                      {ci.loggedBy && <span>by {ci.loggedBy.name}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {showBlockConfirm ? (
              <div className={styles.blockCard}>
                <h4 className={styles.sectionTitle}>
                  Block {detail.attendee.user.name}?
                </h4>
                <p className={styles.muted}>
                  They won&apos;t be able to buy tickets or receive transfers.
                </p>

                <div className={styles.field}>
                  <span className={styles.fieldLabel}>Block scope</span>
                  <Dropdown<"event" | "organization">
                    borderless
                    options={BLOCK_SCOPE_OPTIONS}
                    value={blockScope}
                    onChange={setBlockScope}
                    btnWidth="100%"
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="block-reason" className={styles.fieldLabel}>
                    Reason (optional)
                  </label>
                  <input
                    id="block-reason"
                    type="text"
                    className={styles.input}
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="e.g. Chargeback risk"
                  />
                </div>

                <label htmlFor="block-cancel" className={styles.checkRow}>
                  <Checkbox
                    id="block-cancel"
                    checked={cancelExisting}
                    onCheckedChange={(checked) =>
                      setCancelExisting(checked === true)
                    }
                  />
                  <span>Cancel their active and pending tickets</span>
                </label>

                <div className={styles.blockActions}>
                  <button
                    type="button"
                    onClick={() => setShowBlockConfirm(false)}
                    disabled={isBlocking}
                    className={styles.btnSecondary}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleBlockAttendee}
                    disabled={isBlocking}
                    className={styles.btnDanger}
                  >
                    <Ban size={14} />
                    <span>{isBlocking ? "Blocking..." : "Confirm Block"}</span>
                  </button>
                </div>
              </div>
            ) : (
              !isClosed && (
                <div className={styles.dangerRow}>
                  {!isPending &&
                    (isPaidTicket ? (
                      <div className={styles.refundGroup}>
                        <button
                          type="button"
                          onClick={handleRefundTicket}
                          disabled={!isEligibleForRefund || isRefunding}
                          className={styles.btnDanger}
                          title={refundUnavailableReason || "Refund Ticket"}
                        >
                          <span>
                            {isRefunding ? "Refunding..." : "Refund Ticket"}
                          </span>
                        </button>
                        {refundUnavailableReason && (
                          <span className={styles.hint}>
                            {refundUnavailableReason}
                          </span>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onCancelTicket(detail.attendee.id)}
                        className={styles.btnDanger}
                      >
                        <span>Cancel Ticket</span>
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => setShowBlockConfirm(true)}
                    className={styles.btnDanger}
                    title="Block User"
                  >
                    <Ban size={14} />
                    <span>Block User</span>
                  </button>
                </div>
              )
            )}
          </div>

          <div className={styles.footer}>
            <Link
              to="/passes/$ticketId"
              params={{ ticketId: detail.attendee.id }}
              target="_blank"
              className={styles.passLink}
            >
              <ExternalLink size={14} />
              <span>Public Pass</span>
            </Link>

            <div className={styles.footerActions}>
              {isPending && onDecide ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onDecide(detail.attendee.order.id, "decline")
                    }
                    className={styles.btnDanger}
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onDecide(detail.attendee.order.id, "approve")
                    }
                    className={styles.btnPrimary}
                  >
                    Approve
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onToggleCheckIn(detail.attendee.id)}
                  disabled={isClosed}
                  className={
                    isCheckedIn ? styles.btnSecondary : styles.btnPrimary
                  }
                >
                  {isCheckedIn ? "Undo Check-In" : "Check In"}
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}
