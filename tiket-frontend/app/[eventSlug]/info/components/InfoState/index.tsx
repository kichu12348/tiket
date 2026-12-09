import { Link } from "@tanstack/react-router";
import { LogIn, Settings, TicketX, TriangleAlert } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import styles from "./InfoState.module.css";

export type InfoStateKind = "signin" | "not-registered" | "host" | "error";

interface InfoStateProps {
  kind: InfoStateKind;
  eventSlug: string;
  eventId: string;
  message?: string | null;
  onRetry?: () => void;
}

const ICONS: Record<InfoStateKind, LucideIcon> = {
  signin: LogIn,
  "not-registered": TicketX,
  host: Settings,
  error: TriangleAlert,
};

const COPY: Record<InfoStateKind, { title: string; text: string }> = {
  signin: {
    title: "Sign in to view your registration",
    text: "Use the email you registered with.",
  },
  "not-registered": {
    title: "You're not registered for this event",
    text: "There is no registration under this account.",
  },
  host: {
    title: "You're managing this event",
    text: "Registrations appear here for attendees. Manage yours from the dashboard.",
  },
  error: {
    title: "Couldn't load your registration",
    text: "Something went wrong. Try again.",
  },
};

export default function InfoState({
  kind,
  eventSlug,
  eventId,
  message,
  onRetry,
}: InfoStateProps) {
  const Icon = ICONS[kind];
  const copy = COPY[kind];
  return (
    <section
      className={styles.state}
      role={kind === "error" ? "alert" : "status"}
      aria-label={copy.title}
      data-testid={`info-state-${kind}`}
    >
      <Icon className={styles.icon} size={24} aria-hidden="true" />
      <h2 className={styles.title}>{copy.title}</h2>
      <p className={styles.text}>
        {kind === "error" && message ? message : copy.text}
      </p>
      {kind === "signin" && (
        <Button asChild className={styles.cta}>
          <Link to="/signin" search={{ redirect: `/${eventSlug}/info` }}>
            Sign in
          </Link>
        </Button>
      )}
      {kind === "not-registered" && (
        <Button asChild className={styles.cta}>
          <Link to="/$eventSlug" params={{ eventSlug }}>
            View event
          </Link>
        </Button>
      )}
      {kind === "host" && (
        <Button asChild className={styles.cta}>
          <Link to="/edit/$eventId/overview" params={{ eventId }}>
            Manage Event
          </Link>
        </Button>
      )}
      {kind === "error" && (
        <Button type="button" className={styles.cta} onClick={onRetry}>
          Try again
        </Button>
      )}
    </section>
  );
}
