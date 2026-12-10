import type { RegistrationTicket } from "@/types/registration";
import { canViewPass } from "../../../functions/getTicketStatusLabel";

/**
 * The ticket id behind the hero's "View pass" button. Only set when exactly one
 * ticket can get you in; with several, the ticket rows are the way to a pass.
 */
export function getPrimaryPassId(tickets: RegistrationTicket[]): string | null {
  const viewable = tickets.filter((ticket) => canViewPass(ticket.status));
  return viewable.length === 1 ? viewable[0].id : null;
}
