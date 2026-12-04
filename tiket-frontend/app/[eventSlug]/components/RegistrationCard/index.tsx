import type { CSSProperties } from "react";
import {
  AlarmClock,
  Ban,
  CheckCircle2,
  Clock,
  Settings,
  Ticket,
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
import { formatFriendlyDate } from "../../utils/formatters";
import { formatTicketPrice } from "./functions/formatTicketPrice";
import RegistrationModal from "../RegistrationModal";
import TicketOptions from "./components/TicketOptions";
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
  const title = isAssociated
    ? "Event Dashboard"
    : order
      ? "Your Registration"
      : multiple
        ? "Get Tickets"
        : "Registration";

  const status = card.ended
    ? {
        title: "Registration Closed",
        text: "This event is no longer accepting registrations.",
        Icon: Ban,
      }
    : card.notStarted
      ? {
          title: "Registration Not Started",
          text: `Registration opens on ${formatFriendlyDate(event.registrationStart!)}.`,
          Icon: AlarmClock,
        }
      : !availability
        ? {
            title: "Availability Unavailable",
            text: "We couldn't check ticket availability. Please refresh to try again.",
            Icon: Ticket,
          }
        : card.soldOut
          ? {
              title: "Sold Out",
              text: "All available tickets for this event have been claimed.",
              Icon: Ticket,
            }
          : card.noActiveTickets
            ? {
                title: "No active tickets",
                text: "There are no tickets on sale right now. Check back later.",
                Icon: Ticket,
              }
            : null;

  const selectedIsFree = selected ? Number(selected.tier.price) === 0 : false;
  const cta = event.requireApproval && selectedIsFree ? "Request to Join" : "Register";
  const welcome = card.currentUser?.name
    ? `Welcome, ${card.currentUser.name.trim().split(/\s+/)[0]}!`
    : "Welcome!";
  const themeStyle: CSSProperties = {
    ...generateBrandTheme(event.theme?.color),
    fontFamily: event.theme?.fontFamily,
  };

  return (
    <>
      <section
        className={styles.registrationCard}
        aria-label={title}
        style={themeStyle}
      >
        <h2 className={styles.regHeader}>{title}</h2>
        <div className={styles.body}>
          {isAssociated ? (
            <>
              <div className={styles.notice}>
                <Settings className={styles.icon} aria-hidden="true" />
                <div>
                  <strong>Host / Handler Access</strong>
                  <p>You are managing this event as a host or team handler.</p>
                </div>
              </div>
              {event.status === "draft" && (
                <div className={styles.notice}>
                  <Clock className={styles.icon} aria-hidden="true" />
                  <div>
                    <strong>Draft Event</strong>
                    <p>
                      This event is not published yet. Only your team can see
                      this page.
                    </p>
                  </div>
                </div>
              )}
              {user && (
                <div className={styles.userInfo}>
                  {user.avatarUrl && (
                    <img
                      src={user.avatarUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <strong>{user.name}</strong>
                  <span>{user.email}</span>
                </div>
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
              <div className={styles.notice}>
                <CheckCircle2 className={styles.icon} aria-hidden="true" />
                <div>
                  <strong>
                    {ORDER_STATUS_LABELS[order.status] ?? order.status}
                  </strong>
                  <p>
                    {order.status === "pending_approval"
                      ? "You are registered. The organizer still needs to approve your request."
                      : "You are registered for this event."}
                  </p>
                </div>
              </div>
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
            </>
          ) : (
            <>
              {status && (
                <div className={styles.notice}>
                  <status.Icon className={styles.icon} aria-hidden="true" />
                  <div>
                    <strong>{status.title}</strong>
                    <p>{status.text}</p>
                  </div>
                </div>
              )}
              {!status && (event.requireApproval || card.lowSpots !== null) && (
                <div className={styles.notices}>
                  {card.lowSpots !== null && (
                    <div className={styles.notice}>
                      <AlarmClock className={styles.icon} aria-hidden="true" />
                      <div>
                        <strong>
                          {card.lowSpots}{" "}
                          {card.lowSpots === 1 ? "Spot" : "Spots"} Remaining
                        </strong>
                        <p>Register before the event fills up.</p>
                      </div>
                    </div>
                  )}
                  {event.requireApproval && selectedIsFree && (
                    <div className={styles.notice}>
                      <UserCheck className={styles.icon} aria-hidden="true" />
                      <div>
                        <strong>Approval Required</strong>
                        <p>Your registration is subject to host approval.</p>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {!status && (
                <p className={styles.welcomeText}>
                  {welcome}{" "}
                  {multiple
                    ? "Please choose your ticket."
                    : "To join the event, please register below."}
                </p>
              )}
              {!status && selected && !multiple && (
                <div className={styles.priceBlock}>
                  <span>{selected.tier.name}</span>
                  <strong>{formatTicketPrice(selected.tier.price)}</strong>
                </div>
              )}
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
                <Button
                  type="button"
                  className={styles.joinBtn}
                  onClick={card.openModal}
                >
                  {cta}
                </Button>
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
          tickets={card.activeRows.map(({ tier }) => tier)}
          selectedTicket={selected?.tier ?? null}
          onSelectTicket={card.setSelectedId}
          user={card.currentUser}
          checkout={checkout}
          onUserVerified={card.setCurrentUser}
        />
      )}
    </>
  );
}
