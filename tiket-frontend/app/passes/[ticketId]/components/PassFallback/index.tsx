import React from "react";
import { CheckCircle2 } from "lucide-react";
import type { TicketPassData } from "@/types/ticket";
import { cn } from "@/lib/utils";
import { StyledQR } from "./components/StyledQR";
import { getPassState } from "./functions/getPassState";
import styles from "./PassFallback.module.css";

interface PassFallbackProps {
  pass: TicketPassData;
}

/**
 * Pass for tiers without a ticket template: a large QR code with the
 * attendee name, ticket type and code underneath.
 */
export function PassFallback({ pass }: PassFallbackProps) {
  const state = getPassState(pass.status);
  const Icon = state.notice?.icon;

  return (
    <section className={styles.hero} data-testid="pass-fallback">
      <p className={styles.eyebrow}>{pass.event.title}</p>

      {state.notice && Icon ? (
        <div
          className={cn(
            styles.notice,
            state.notice.tone === "warning"
              ? styles.noticeWarning
              : styles.noticeDanger,
          )}
          data-testid="status-badge-container"
        >
          <Icon size={44} aria-hidden="true" />
          <span
            className={styles.noticeLabel}
            data-testid="ticket-status-badge"
          >
            {state.notice.label}
          </span>
        </div>
      ) : (
        <div
          className={cn(styles.qrPanel, state.isDimmed && styles.qrDimmed)}
          data-testid="qr-container"
        >
          <StyledQR value={pass.qrCode || pass.id} />
          {state.isCheckedIn && (
            <div className={styles.stamp} data-testid="ticket-status-badge">
              <CheckCircle2 size={16} aria-hidden="true" />
              CHECKED IN
            </div>
          )}
        </div>
      )}

      <div className={styles.details}>
        <h1 className={styles.name}>{pass.attendee.name}</h1>
        <span className={styles.typePill}>{pass.ticketType.name}</span>
        <div className={styles.codeRow}>
          <span className={styles.codeLabel}>Code</span>
          <span className={styles.code} data-testid="pass-code">
            {pass.qrCode}
          </span>
        </div>
      </div>

      <p className={styles.hint}>{state.hint}</p>
    </section>
  );
}
