import type { TicketType } from "@/types/ticketType";
import type { Availability } from "@/types/commerce";
import {
  isTicketSelectable,
  type TicketSelectionSearch,
} from "../../../../utils/ticketSelection";

export function resolveRegistrationTicket(
  search: TicketSelectionSearch,
  ticketTypes: TicketType[],
  availability: Availability | null,
) {
  const tiers = (availability?.tiers ?? ticketTypes).filter(
    (tier) => !tier.isHidden,
  );
  const now = Date.now();
  const ticketParam = search.t || search.ticketTypeId || search.ticket_id;
  const selected = ticketParam
    ? (tiers.find(
        (tier) => tier.id.toLowerCase() === ticketParam.toLowerCase(),
      ) ??
      tiers.find(
        (tier) => tier.name.toLowerCase() === ticketParam.toLowerCase(),
      ))
    : tiers.length === 1
      ? tiers[0]
      : undefined;
  const canChange = tiers.length > 1;
  const ticket =
    selected &&
    isTicketSelectable(selected, now) &&
    (availability?.remaining ?? Infinity) > 0
      ? selected
      : null;
  return { ticket, stale: !ticket && Boolean(ticketParam), canChange };
}

export function getRegistrationSearch(search: TicketSelectionSearch) {
  const ticket = search.t || search.ticketTypeId || search.ticket_id;
  return ticket ? { t: ticket } : {};
}
