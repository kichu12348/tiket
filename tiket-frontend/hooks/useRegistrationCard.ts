import { useState } from "react";
import type { Availability } from "@/types/commerce";
import type { Event } from "@/types/event";
import {
  getTicketStatus,
  isTicketSelectable,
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
  const mode = simple ? "registration" : tiers.length === 1 ? "price" : "radio";
  const rows = tiers.map((tier) => ({
    tier,
    selectable: isTicketSelectable(tier, now),
    status: getTicketStatus(tier, now),
  }));
  const [selectedId, setSelectedId] = useState(initialSelection?.t);
  const selected =
    rows.find(({ tier, selectable }) => tier.id === selectedId && selectable) ??
    rows.find(({ selectable }) => selectable);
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
  const search = selected ? { t: selected.tier.id } : undefined;
  return {
    mode,
    rows,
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
