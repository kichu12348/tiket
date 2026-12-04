import { useCallback, useEffect, useState } from "react";
import { useCheckout } from "@/hooks/useCheckout";
import type { Availability } from "@/types/commerce";
import type { Event } from "@/types/event";
import type { RegistrationUser } from "@/app/[eventSlug]/components/RegistrationModal/types";
import {
  getTicketStatus,
  isTicketSelectable,
  type TicketSelectionSearch,
} from "@/app/[eventSlug]/utils/ticketSelection";

export function useRegistrationCard(
  event: Event,
  user: RegistrationUser | null,
  availability?: Availability | null,
  initialSelection?: TicketSelectionSearch,
) {
  const now = Date.now();
  const rows = (availability?.tiers ?? [])
    .filter((tier) => !tier.isHidden)
    .map((tier) => ({
      tier,
      selectable: isTicketSelectable(tier, now),
      status: getTicketStatus(tier, now),
    }));
  const activeRows = rows.filter(({ selectable }) => selectable);
  const [selectedId, setSelectedId] = useState(
    initialSelection?.t ??
      initialSelection?.ticketTypeId ??
      initialSelection?.ticket_id,
  );
  const selected =
    activeRows.find(({ tier }) => tier.id === selectedId) ?? activeRows[0];

  const notStarted = Boolean(
    event.registrationStart && Date.parse(event.registrationStart) > now,
  );
  const ended = [event.registrationEnd, event.endDate].some(
    (date) => date && Date.parse(date) <= now,
  );
  const soldOut =
    availability?.remaining === 0 ||
    (rows.length > 0 && rows.every(({ status }) => status === "Sold Out"));
  const noActiveTickets = Boolean(availability) && !selected;
  const remaining = availability?.remaining;
  const lowSpots =
    remaining != null && remaining >= 1 && remaining <= 5 ? remaining : null;

  // The user can change on the client once a guest verifies their email.
  const [currentUser, setCurrentUser] = useState<RegistrationUser | null>(user);
  useEffect(() => {
    setCurrentUser(user);
  }, [user]);
  const checkout = useCheckout(event.id, currentUser);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const openModal = useCallback(() => setIsModalOpen(true), []);
  const closeModal = useCallback(() => setIsModalOpen(false), []);

  return {
    rows,
    activeRows,
    selected,
    setSelectedId,
    notStarted,
    ended,
    soldOut,
    noActiveTickets,
    lowSpots,
    currentUser,
    setCurrentUser,
    checkout,
    isModalOpen,
    openModal,
    closeModal,
  };
}
