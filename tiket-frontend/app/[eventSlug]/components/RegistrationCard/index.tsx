import type { CSSProperties } from "react";
import {
  AlarmClock,
  CheckCircle2,
  Clock,
  Settings,
  UserCheck,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useRegistrationCard } from "@/hooks/useRegistrationCard";
import { generateBrandTheme } from "@/lib/color";
import type { AuthenticatedUser } from "../../api/eventApi";
import type { Event } from "@/types/event";
import type { Availability } from "@/types/commerce";
import type { TicketSelectionSearch } from "../../utils/ticketSelection";
import { getCardCopy } from "./functions/getCardCopy";
import { getRegistrationStatus } from "./functions/getRegistrationStatus";
import RegistrationModal from "../RegistrationModal";
import Notice from "./components/Notice";
import SinglePrice from "./components/SinglePrice";
import TicketOptions from "./components/TicketOptions";
import UserRow from "./components/UserRow";
import styles from "./RegistrationCard.module.css";

interface RegistrationCardProps {
  event: Event;
  user: AuthenticatedUser | null;
  isAssociated?: boolean;
  availability?: Availability | null;
  initialSelection?: TicketSelectionSearch;
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  completed: "Confirmed",
  pending_approval: "Pending Approval",
  pending: "Payment Pending",
};

export default function RegistrationCard({
  event,
  user,
  isAssociated = false,
  availability,
  initialSelection,
}: RegistrationCardProps) {
  const card = useRegistrationCard(event, user, availability, initialSelection);
  const { checkout, selected } = card;
  const multiple = card.activeRows.length > 1;
  const order = checkout.activeOrder;
  const passTicketId =
    order?.status === "completed"
      ? (order.ticketId ?? checkout.completedTicketId)
      : null;
  // A guest registered without logging in, so their ticket sits behind sign in.
  const signInRedirect = `/${event.slug}/info`;
  const status = getRegistrationStatus({
    event,
    availability,
    ended: card.ended,
    notStarted: card.notStarted,
    soldOut: card.soldOut,
    noActiveTickets: card.noActiveTickets,
  });
  const selectedIsFree = selected ? Number(selected.tier.price) === 0 : false;
  const copy = getCardCopy({
    isAssociated,
    hasOrder: Boolean(order),
    multiple,
    hasPaidTicket: Boolean(selected) && !selectedIsFree,
    selectedIsFree,
    requireApproval: event.requireApproval,
    userName: card.currentUser?.name,
  });
  const showApprovalNotice =
    event.requireApproval && selectedIsFree && !multiple;
  const themeStyle: CSSProperties = {
    ...generateBrandTheme(event.theme?.color),
    fontFamily: event.theme?.fontFamily,
  };
  const registrantAvatar =
    user && user.id === card.currentUser?.id ? user.avatarUrl : undefined;

  return (
    <>
      <section
        className={styles.registrationCard}
        aria-label={copy.title}
        style={themeStyle}
      >
        <h2 className={styles.regHeader}>{copy.title}</h2>
        <div className={styles.body}>
          {isAssociated ? (
            <>
              <div className={styles.notices}>
                <Notice
                  Icon={Settings}
                  title="Host / Handler Access"
                  text="You are managing this event as a host or team handler."
                />
                {event.status === "draft" && (
                  <Notice
                    Icon={Clock}
                    title="Draft Event"
                    text="This event is not published yet. Only your team can see this page."
                  />
                )}
              </div>
              {user && (
                <UserRow
                  name={user.name}
                  email={user.email}
                  avatarUrl={user.avatarUrl}
                />
              )}
              <Button asChild className={styles.joinBtn}>
                <Link
                  to="/edit/$eventId/overview"
                  params={{ eventId: event.id }}
                >
                  Manage Event
                </Link>
              </Button>
            </>
          ) : order ? (
            <>
              <Notice
                Icon={CheckCircle2}
                title={ORDER_STATUS_LABELS[order.status] ?? order.status}
                text={
                  order.status === "pending_approval"
                    ? "You are registered. The organizer still needs to approve your request."
                    : "You are registered for this event."
                }
              />
              {user ? (
                <>
                  {passTicketId && (
                    <Button asChild className={styles.joinBtn}>
                      <Link
                        to="/passes/$ticketId"
                        params={{ ticketId: passTicketId }}
                      >
                        View Entry Pass
                      </Link>
                    </Button>
                  )}
                  <Button
                    asChild
                    className={
                      passTicketId ? styles.secondaryBtn : styles.joinBtn
                    }
                  >
                    <Link
                      to="/$eventSlug/info"
                      params={{ eventSlug: event.slug }}
                    >
                      View Registration
                    </Link>
                  </Button>
                </>
              ) : (
                <Button asChild className={styles.joinBtn}>
                  <Link to="/signin" search={{ redirect: signInRedirect }}>
                    Sign in to view your ticket
                  </Link>
                </Button>
              )}
            </>
          ) : (
            <>
              {status && (
                <div className={styles.notices}>
                  <Notice
                    Icon={status.Icon}
                    title={status.title}
                    text={status.text}
                  />
                </div>
              )}
              {!status && (showApprovalNotice || card.lowSpots !== null) && (
                <div className={styles.notices}>
                  {card.lowSpots !== null && (
                    <Notice
                      Icon={AlarmClock}
                      title={`${card.lowSpots} ${card.lowSpots === 1 ? "Spot" : "Spots"} Remaining`}
                      text="Register before the event fills up."
                    />
                  )}
                  {showApprovalNotice && (
                    <Notice
                      Icon={UserCheck}
                      title="Approval Required"
                      text="Your registration is subject to host approval."
                    />
                  )}
                </div>
              )}
              {!status && selected && !multiple && !selectedIsFree && (
                <SinglePrice
                  name={selected.tier.name}
                  price={selected.tier.price}
                />
              )}
              {!status && <p className={styles.welcomeText}>{copy.welcome}</p>}
              {multiple && (
                <TicketOptions
                  rows={
                    status
                      ? card.rows.map((row) => ({ ...row, selectable: false }))
                      : card.rows
                  }
                  selectedId={status ? undefined : selected?.tier.id}
                  onSelect={card.setSelectedId}
                  requireApproval={event.requireApproval}
                />
              )}
              {status || !selected ? (
                <Button type="button" className={styles.joinBtn} disabled>
                  {status?.title ?? "Tickets Unavailable"}
                </Button>
              ) : (
                <>
                  {card.currentUser && (
                    <UserRow
                      name={card.currentUser.name}
                      email={card.currentUser.email}
                      avatarUrl={registrantAvatar}
                    />
                  )}
                  <Button
                    type="button"
                    className={styles.joinBtn}
                    onClick={card.openModal}
                  >
                    {copy.cta}
                  </Button>
                </>
              )}
            </>
          )}
        </div>
      </section>
      {!isAssociated && (
        <RegistrationModal
          event={event}
          isOpen={card.isModalOpen}
          onClose={card.closeModal}
          hasCoupons={availability?.hasCoupons ?? false}
          tickets={card.activeRows.map(({ tier }) => tier)}
          selectedTicket={selected?.tier ?? null}
          onSelectTicket={card.setSelectedId}
          user={card.currentUser}
          checkout={checkout}
        />
      )}
    </>
  );
}
