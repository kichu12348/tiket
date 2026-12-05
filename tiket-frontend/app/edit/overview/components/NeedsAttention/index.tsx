import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import type { AttentionItem } from "../../functions/attention";
import styles from "./NeedsAttention.module.css";

interface NeedsAttentionProps {
  eventId: string;
  items: AttentionItem[];
}

function ActionLink({
  eventId,
  item,
}: {
  eventId: string;
  item: AttentionItem;
}) {
  const content = (
    <>
      <span>{item.actionLabel}</span>
      <ArrowRight size={14} />
    </>
  );

  switch (item.kind) {
    case "approvals":
      return (
        <Link
          to="/edit/$eventId/attendees"
          params={{ eventId }}
          search={{ status: "pending_approval" }}
          className={styles.action}
        >
          {content}
        </Link>
      );
    case "location":
      return (
        <Link
          to="/edit/$eventId/details"
          params={{ eventId }}
          className={styles.action}
        >
          {content}
        </Link>
      );
    case "publish":
      return (
        <Link
          to="/edit/$eventId/settings"
          params={{ eventId }}
          className={styles.action}
        >
          {content}
        </Link>
      );
    case "tickets":
    case "soldOut":
      return (
        <Link
          to="/edit/$eventId/tickets"
          params={{ eventId }}
          className={styles.action}
        >
          {content}
        </Link>
      );
  }
}

/** Short list of things to fix. Renders nothing when there is nothing to fix. */
export default function NeedsAttention({ eventId, items }: NeedsAttentionProps) {
  if (items.length === 0) return null;

  return (
    <section className={styles.section} aria-label="Needs attention">
      {items.map((item) => (
        <div key={item.kind} className={styles.row} data-kind={item.kind}>
          <span className={styles.message}>{item.message}</span>
          <ActionLink eventId={eventId} item={item} />
        </div>
      ))}
    </section>
  );
}
