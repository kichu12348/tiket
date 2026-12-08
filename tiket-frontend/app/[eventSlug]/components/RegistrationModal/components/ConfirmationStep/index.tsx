import { Link } from "@tanstack/react-router";
import { CheckCircle2, Clock, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import styles from "./ConfirmationStep.module.css";

interface ConfirmationStepProps {
  eventTitle: string;
  status: string | undefined;
  ticketId: string | null;
  alreadyRegistered: boolean;
  /** Set for a guest: the address their pass was emailed to. */
  guestEmail?: string;
  onClose: () => void;
}

export default function ConfirmationStep({
  eventTitle,
  status,
  ticketId,
  alreadyRegistered,
  guestEmail,
  onClose,
}: ConfirmationStepProps) {
  const isPending = status === "pending_approval";
  const title = alreadyRegistered
    ? "Already Registered"
    : isPending
      ? "Pending Approval"
      : guestEmail
        ? "Thank you for registering!"
        : "Registration Confirmed";
  const text = isPending
    ? alreadyRegistered
      ? `You have already requested to join ${eventTitle}. The organizer will review your request.`
      : `Your request to join ${eventTitle} was sent. The organizer will review it and you will be notified.`
    : alreadyRegistered
      ? `You are already registered for ${eventTitle}.`
      : guestEmail
        ? `You're in for ${eventTitle}. We emailed your entry pass to ${guestEmail}.`
        : `You're in. Your entry pass for ${eventTitle} is ready.`;
  const Icon = isPending ? Clock : CheckCircle2;

  return (
    <div className={styles.step} role="status">
      <span className={styles.icon} aria-hidden="true">
        <Icon size={32} />
      </span>
      <h2 className={styles.title}>{title}</h2>
      <p className={styles.text}>{text}</p>
      <div className={styles.actions}>
        {!isPending && ticketId && (
          <Button asChild className={styles.cta}>
            <Link to="/passes/$ticketId" params={{ ticketId }}>
              <Ticket size={16} aria-hidden="true" />
              View Entry Pass
            </Link>
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          className={styles.secondary}
          onClick={onClose}
        >
          Done
        </Button>
      </div>
    </div>
  );
}
