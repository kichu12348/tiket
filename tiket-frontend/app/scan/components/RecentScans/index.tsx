import type { ScanResultItem } from "../../types";
import { formatScanTime, getScanTitle } from "../../functions/scanResult";
import styles from "./RecentScans.module.css";

interface RecentScansProps {
  scans: ScanResultItem[];
  isUndoing: boolean;
  onUndo: (ticketId: string) => void;
}

export default function RecentScans({
  scans,
  isUndoing,
  onUndo,
}: RecentScansProps) {
  if (scans.length === 0) return null;

  return (
    <section className={styles.section} data-testid="scan-recent">
      <h2 className={styles.heading}>Recent</h2>
      <ul className={styles.list}>
        {scans.map((scan) => {
          const canUndo =
            scan.status === "success" && scan.ticketId && !scan.undone;
          return (
            <li key={scan.id} className={styles.row}>
              <span
                className={
                  scan.status === "success" && !scan.undone
                    ? styles.dotSuccess
                    : scan.status === "error"
                      ? styles.dotError
                      : styles.dotMuted
                }
              />
              <div className={styles.text}>
                <span className={styles.name}>{getScanTitle(scan)}</span>
                <span className={styles.detail}>
                  {scan.status === "error"
                    ? scan.message
                    : scan.undone
                      ? "Undone"
                      : scan.ticketTier || "Checked in"}
                </span>
              </div>
              <span className={styles.time}>
                {formatScanTime(scan.scannedAt)}
              </span>
              {canUndo && (
                <button
                  type="button"
                  className={styles.undoBtn}
                  onClick={() => onUndo(scan.ticketId!)}
                  disabled={isUndoing}
                  aria-label={`Undo check-in for ${getScanTitle(scan)}`}
                >
                  Undo
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
