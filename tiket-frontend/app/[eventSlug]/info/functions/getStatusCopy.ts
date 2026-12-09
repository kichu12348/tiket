import type { RegistrationStatus } from "@/types/registration";

export type StatusTone = "success" | "warning" | "danger" | "info";

export interface StatusCopy {
  title: string;
  text: string;
  tone: StatusTone;
}

export function getStatusCopy(
  status: RegistrationStatus,
  hasPaidOrder: boolean,
): StatusCopy {
  switch (status) {
    case "confirmed":
      return {
        title: "You're in",
        text: "Your registration is confirmed. Show your pass at the entrance.",
        tone: "success",
      };
    case "pending_approval":
      return {
        title: "Awaiting approval",
        text: "The organizer still needs to approve your request. This is not an entry pass.",
        tone: "warning",
      };
    case "declined":
      return {
        title: "Registration declined",
        text: hasPaidOrder
          ? "The organizer declined your registration. Your payment is being refunded."
          : "The organizer declined your registration.",
        tone: "danger",
      };
    case "refund_pending":
      return {
        title: "Refund in progress",
        text: "Your refund is being processed.",
        tone: "info",
      };
    case "cancelled":
      return {
        title: "Registration cancelled",
        text: "This registration was cancelled.",
        tone: "danger",
      };
  }
}
