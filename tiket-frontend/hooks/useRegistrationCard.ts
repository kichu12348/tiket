import { useState } from "react";
import type { Availability } from "@/types/commerce";
import type { Event } from "@/types/event";
import {
  getOrderLimit,
  getTicketLimit,
  getTicketStatus,
  parseTicketCart,
  type TicketCart,
  type TicketSelectionSearch,
} from "@/app/[eventSlug]/utils/ticketSelection";

export function useRegistrationCard(
  event: Event,
  availability?: Availability | null,
  initialSelection?: TicketSelectionSearch,
) {
  const now = Date.now();
  const tiers = (availability?.tiers ?? []).filter((tier) => !tier.isHidden);
  const [onlyTier] = tiers;
  const simple =
    tiers.length === 0 ||
    (tiers.length === 1 &&
      Number(onlyTier?.price) === 0 &&
      onlyTier?.name.trim().toLowerCase() === "general admission");
  const mode = simple
    ? "registration"
    : tiers.length === 1
      ? "price"
      : event.maxTicketsPerUser === 1
        ? "radio"
        : "quantity";
  const orderLimit = getOrderLimit(
    event.maxTicketsPerUser,
    availability?.remaining,
  );
  const rows = tiers.map((tier) => ({
    tier,
    limit: getTicketLimit(tier, now),
    status: getTicketStatus(tier, now),
  }));
  const [selectedId, setSelectedId] = useState(initialSelection?.t);
  const [requestedCart, setRequestedCart] = useState<TicketCart>(() => {
    if (initialSelection?.cart)
      return parseTicketCart(initialSelection.cart) ?? [];
    return initialSelection?.t
      ? [{ ticketTypeId: initialSelection.t, quantity: 1 }]
      : [];
  });
  const selected =
    rows.find(({ tier, limit }) => tier.id === selectedId && limit > 0) ??
    rows.find(({ limit }) => limit > 0);

  let total = 0;
  const cart: TicketCart = [];
  for (const { tier, limit } of rows) {
    const requested = requestedCart.find(
      (item) => item.ticketTypeId === tier.id,
    );
    const quantity = Math.min(
      requested?.quantity ?? 0,
      limit,
      orderLimit - total,
    );
    if (quantity > 0) {
      cart.push({ ticketTypeId: tier.id, quantity });
      total += quantity;
    }
  }

  function changeQuantity(ticketTypeId: string, difference: number) {
    const current =
      cart.find((item) => item.ticketTypeId === ticketTypeId)?.quantity ?? 0;
    const limit = rows.find(({ tier }) => tier.id === ticketTypeId)?.limit ?? 0;
    const quantity = Math.min(
      current + difference,
      limit,
      orderLimit - total + current,
    );
    setRequestedCart([
      ...cart.filter((item) => item.ticketTypeId !== ticketTypeId),
      ...(quantity > 0 ? [{ ticketTypeId, quantity }] : []),
    ]);
  }

  const notStarted = Boolean(
    event.registrationStart && Date.parse(event.registrationStart) > now,
  );
  const ended = [event.registrationEnd, event.endDate].some(
    (date) => date && Date.parse(date) <= now,
  );
  const soldOut =
    availability?.remaining === 0 ||
    (rows.length > 0 && rows.every(({ status }) => status === "Sold Out"));
  const unavailable = rows.length > 0 && !selected;
  const remaining = availability?.remaining;
  const lowSpots =
    simple && remaining != null && remaining >= 1 && remaining <= 5
      ? remaining
      : null;
  const search =
    mode === "quantity"
      ? total === 1 && cart[0]
        ? { t: cart[0].ticketTypeId }
        : { cart: JSON.stringify(cart) }
      : selected
        ? { t: selected.tier.id }
        : undefined;

  return {
    mode,
    rows,
    cart,
    total,
    orderLimit,
    changeQuantity,
    selected,
    setSelectedId,
    notStarted,
    ended,
    soldOut,
    unavailable,
    lowSpots,
    search,
  };
}
