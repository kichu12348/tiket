import { Ban, Clock, RotateCcw } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { TicketStatus } from "@/types/ticket";

export interface PassNotice {
  label: string;
  icon: LucideIcon;
  tone: "warning" | "danger";
}

export interface PassState {
  /** Set when the QR must be hidden and replaced by a status notice. */
  notice: PassNotice | null;
  /** The QR is shown but greyed out because the pass cannot be scanned. */
  isDimmed: boolean;
  isCheckedIn: boolean;
  hint: string;
}

/** Maps a ticket status to what the pass shows in place of, or around, the QR. */
export function getPassState(status: TicketStatus): PassState {
  switch (status) {
    case "pending_approval":
      return {
        notice: { label: "PENDING APPROVAL", icon: Clock, tone: "warning" },
        isDimmed: false,
        isCheckedIn: false,
        hint: "Registration awaiting organizer approval. Not valid for entry.",
      };
    case "cancelled":
      return {
        notice: { label: "CANCELLED", icon: Ban, tone: "danger" },
        isDimmed: false,
        isCheckedIn: false,
        hint: "This ticket registration has been cancelled.",
      };
    case "refunded":
      return {
        notice: { label: "REFUNDED", icon: RotateCcw, tone: "danger" },
        isDimmed: false,
        isCheckedIn: false,
        hint: "This ticket has been refunded and is no longer valid.",
      };
    case "pending":
      return {
        notice: { label: "PAYMENT PENDING", icon: Clock, tone: "warning" },
        isDimmed: false,
        isCheckedIn: false,
        hint: "Payment confirmation is pending. Not valid for entry.",
      };
    case "used":
      return {
        notice: null,
        isDimmed: true,
        isCheckedIn: true,
        hint: "Already checked in",
      };
    case "active":
      return {
        notice: null,
        isDimmed: false,
        isCheckedIn: false,
        hint: "Present this code at venue entrance",
      };
    default:
      return {
        notice: null,
        isDimmed: true,
        isCheckedIn: false,
        hint: "This pass is not valid for entry.",
      };
  }
}
