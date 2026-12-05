import { CheckCircle2, CircleAlert, RotateCcw, ScanLine } from "lucide-react";
import type { ScanResultItem } from "../../types";
import { getScanTitle } from "../../functions/scanResult";
import styles from "./ScanFeedback.module.css";

interface ScanFeedbackProps {
  result: ScanResultItem | null;
  isUndoing: boolean;
  onUndo: (ticketId: string) => void;
}

export default function ScanFeedback({
  result,
  isUndoing,
  onUndo,
}: ScanFeedbackProps) {
  if (!result) {
    return (
      <div className={styles.idle} data-testid="scan-feedback-idle">
        <ScanLine size={18} />
        <span>Point the camera at a ticket QR code.</span>
      </div>
    );
  }

  if (result.status === "error") {
    return (
      <div
        className={`${styles.card} ${styles.error}`}
        role="alert"
        data-testid="scan-feedback-error"
      >
        <CircleAlert size={22} className={styles.icon} />
        <div className={styles.text}>
          <span className={styles.title}>Not valid</span>
          <span className={styles.detail}>{result.message}</span>
        </div>
      </div>
    );
  }

  if (result.undone) {
    return (
      <div
        className={`${styles.card} ${styles.neutral}`}
        role="status"
        data-testid="scan-feedback-undone"
      >
        <RotateCcw size={22} className={styles.icon} />
        <div className={styles.text}>
          <span className={styles.title}>Check-in undone</span>
          <span className={styles.detail}>{getScanTitle(result)}</span>
        </div>
      </div>
    );
  }

  const meta = [result.ticketTier, result.attendeeEmail]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={`${styles.card} ${styles.success}`}
      role="status"
      data-testid="scan-feedback-success"
    >
      <CheckCircle2 size={22} className={styles.icon} />
      <div className={styles.text}>
        <span className={styles.title}>{getScanTitle(result)}</span>
        <span className={styles.detail}>{meta || result.message}</span>
      </div>
      {result.ticketId && (
        <button
          type="button"
          className={styles.undoBtn}
          onClick={() => onUndo(result.ticketId!)}
          disabled={isUndoing}
          data-testid="scan-undo"
        >
          {isUndoing ? "Undoing..." : "Undo"}
        </button>
      )}
    </div>
  );
}
