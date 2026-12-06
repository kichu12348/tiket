import { AlarmClock, Ban, Ticket, type LucideIcon } from "lucide-react";
import type { Availability } from "@/types/commerce";
import type { Event } from "@/types/event";
import { formatFriendlyDate } from "../../../utils/formatters";

export interface RegistrationStatus {
  title: string;
  text: string;
  Icon: LucideIcon;
}

interface StatusInput {
  event: Event;
  availability?: Availability | null;
  ended: boolean;
  notStarted: boolean;
  soldOut: boolean;
  noActiveTickets: boolean;
}

export function getRegistrationStatus({
  event,
  availability,
  ended,
  notStarted,
  soldOut,
  noActiveTickets,
}: StatusInput): RegistrationStatus | null {
  if (ended) {
    return {
      title: "Registration Closed",
      text: "This event is no longer accepting registrations.",
      Icon: Ban,
    };
  }
  if (notStarted) {
    return {
      title: "Registration Not Started",
      text: `Registration opens on ${formatFriendlyDate(event.registrationStart!)}.`,
      Icon: AlarmClock,
    };
  }
  if (!availability) {
    return {
      title: "Availability Unavailable",
      text: "We couldn't check ticket availability. Please refresh to try again.",
      Icon: Ticket,
    };
  }
  if (soldOut) {
    return {
      title: "Sold Out",
      text: "All available tickets for this event have been claimed.",
      Icon: Ticket,
    };
  }
  if (noActiveTickets) {
    return {
      title: "No active tickets",
      text: "There are no tickets on sale right now. Check back later.",
      Icon: Ticket,
    };
  }
  return null;
}