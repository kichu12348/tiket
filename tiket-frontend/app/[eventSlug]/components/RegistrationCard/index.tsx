import { AlarmClock, Ban, Settings, Ticket, UserCheck } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useRegistrationCard } from "@/hooks/useRegistrationCard";
import type { AuthenticatedUser } from "../../api/eventApi";
import type { Event } from "@/types/event";
import type { Availability } from "@/types/commerce";
import type { TicketSelectionSearch } from "../../utils/ticketSelection";
import { formatFriendlyDate } from "../../utils/formatters";
import { formatTicketPrice } from "./functions/formatTicketPrice";
import TicketOptions from "./components/TicketOptions";
import styles from "./RegistrationCard.module.css";

interface RegistrationCardProps {
  event: Event;
  user: AuthenticatedUser | null;
  isAssociated?: boolean;
  availability?: Availability | null;
  initialSelection?: TicketSelectionSearch;
}

export default function RegistrationCard({
  event,
  user,
  isAssociated = false,
  availability,
  initialSelection,
}: RegistrationCardProps) {
  const card = useRegistrationCard(event, availability, initialSelection);
  const simple = card.mode === "registration";
  const title = isAssociated
    ? "Event Dashboard"
    : simple
      ? "Registration"
      : "Get Tickets";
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
          : null;

  const cta = simple
    ? event.requireApproval
      ? "Request to Join"
      : "Register"
    : "Get Ticket";
  const welcome = user?.name
    ? `Welcome, ${user.name.trim().split(/\s+/)[0]}!`
    : "Welcome!";
  const showOptions = card.mode === "radio" || card.mode === "quantity";

  return (
    <section className={styles.registrationCard} aria-label={title}>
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
              <Link to="/edit/$eventId/overview" params={{ eventId: event.id }}>
                Manage Event
              </Link>
            </Button>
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
            {!status &&
              simple &&
              (event.requireApproval || card.lowSpots !== null) && (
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
                  {event.requireApproval && (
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
            {!simple && card.mode === "price" && card.rows[0] && (
              <div className={styles.priceBlock}>
                <span>Ticket Price</span>
                <strong>{formatTicketPrice(card.rows[0].tier.price)}</strong>
                {card.rows[0].status && <span>{card.rows[0].status}</span>}
              </div>
            )}
            {!status && (
              <p className={styles.welcomeText}>
                {welcome}{" "}
                {simple
                  ? "To join the event, please register below."
                  : showOptions
                    ? "Please choose your tickets."
                    : "To join the event, please get your ticket below."}
              </p>
            )}
            {(card.mode === "radio" || card.mode === "quantity") && (
              <TicketOptions
                mode={card.mode}
                rows={
                  status
                    ? card.rows.map((row) => ({ ...row, limit: 0 }))
                    : card.rows
                }
                selectedId={status ? undefined : card.selected?.tier.id}
                onSelect={card.setSelectedId}
                cart={status ? [] : card.cart}
                atOrderLimit={Boolean(status) || card.total >= card.orderLimit}
                onChangeQuantity={card.changeQuantity}
                requireApproval={event.requireApproval}
              />
            )}
            {!status &&
              !simple &&
              event.requireApproval &&
              card.rows.some(({ tier }) => Number(tier.price) === 0) && (
                <p className={styles.subtleText}>
                  Free orders require host approval.
                </p>
              )}
            {status ||
            card.unavailable ||
            (card.mode === "quantity" && card.total === 0) ? (
              <Button type="button" className={styles.joinBtn} disabled>
                {status?.title ??
                  (card.unavailable ? "Tickets Unavailable" : cta)}
              </Button>
            ) : (
              <Button asChild className={styles.joinBtn}>
                <Link
                  to="/$eventSlug/form"
                  params={{ eventSlug: event.slug }}
                  search={card.search}
                >
                  {cta}
                </Link>
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
