import type { TicketType } from "@/types/ticketType";
import type { Availability } from "@/types/commerce";
import type { PurchaseItem } from "@/types/order";
import type { FormField } from "@/types/form";
import type { Event } from "@/types/event";
import {
  getOrderLimit,
  getTicketLimit,
  parseTicketCart,
  type TicketSelectionSearch,
} from "../../../../utils/ticketSelection";
import { buildFormResponses } from "../utils";

export interface RegistrationTicketLine {
  ticket: TicketType;
  quantity: number;
}

export function resolveRegistrationTickets(
  search: TicketSelectionSearch,
  event: Event,
  ticketTypes: TicketType[],
  availability: Availability | null,
) {
  const tiers = (availability?.tiers ?? ticketTypes).filter(
    (tier) => !tier.isHidden,
  );
  const orderLimit = getOrderLimit(
    event.maxTicketsPerUser,
    availability?.remaining,
  );
  const now = Date.now();
  const ticketParam = search.t || search.ticketTypeId || search.ticket_id;
  const cart = search.cart !== undefined ? parseTicketCart(search.cart) : null;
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
  const lines: RegistrationTicketLine[] = [];
  let quantity = 0;

  if (search.cart !== undefined) {
    if (!cart) return { lines: [], stale: true, canChange };
    for (const item of cart) {
      const ticket = tiers.find(
        (tier) => tier.id.toLowerCase() === item.ticketTypeId.toLowerCase(),
      );
      quantity += item.quantity;
      if (
        !ticket ||
        item.quantity > getTicketLimit(ticket, now) ||
        quantity > orderLimit
      ) {
        return { lines: [], stale: true, canChange };
      }
      lines.push({ ticket, quantity: item.quantity });
    }
  } else if (selected && getTicketLimit(selected, now) > 0 && orderLimit > 0) {
    lines.push({ ticket: selected, quantity: 1 });
  }

  return {
    lines,
    stale: lines.length === 0 && Boolean(ticketParam),
    canChange,
  };
}

export function buildTicketPurchases(
  lines: RegistrationTicketLine[],
  fields: FormField[],
  answers: Record<string, unknown>,
): PurchaseItem[] {
  return lines.flatMap(({ ticket, quantity }) => {
    const formResponses = buildFormResponses(fields, answers, ticket.id);
    return Array.from({ length: quantity }, () => ({
      ticketTypeId: ticket.id,
      formResponses,
    }));
  });
}

export function getRegistrationSearch(search: TicketSelectionSearch) {
  if (search.cart !== undefined) return { cart: search.cart };
  const ticket = search.t || search.ticketTypeId || search.ticket_id;
  return ticket ? { t: ticket } : {};
}
