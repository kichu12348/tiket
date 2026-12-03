import { Link } from "@tanstack/react-router";
import { Ticket, ChevronLeft } from "lucide-react";
import type { EmptyStateProps } from "../types";
import styles from "./EmptyState.module.css";

export default function EmptyState({
  slug,
  search,
  stale,
  canChange,
}: EmptyStateProps) {
  return (
    <div className={styles.emptyState}>
      <Ticket size={32} className={styles.emptyIcon} />
      <h2 className={styles.emptyTitle}>
        {!stale && canChange ? "Choose Your Tickets" : "Tickets Unavailable"}
      </h2>
      <p className={styles.emptyDesc}>
        {stale
          ? "Your selection is no longer available. Choose your tickets again on the event page."
          : canChange
            ? "Choose your tickets on the event page to continue."
            : "Ticket sales for this event are not currently open."}
      </p>
      <Link
        to="/$eventSlug"
        params={{ eventSlug: slug }}
        search={search}
        className={styles.backBtn}
      >
        <ChevronLeft size={18} />
        <span>Back to Event</span>
      </Link>
    </div>
  );
}
