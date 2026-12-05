import { useParams } from "@tanstack/react-router";
import { useTicketScanner } from "./hooks/useTicketScanner";
import { useCameraScanner } from "./hooks/useCameraScanner";
import Viewfinder from "./components/Viewfinder";
import ScanFeedback from "./components/ScanFeedback";
import ManualEntry from "./components/ManualEntry";
import RecentScans from "./components/RecentScans";
import styles from "./ScanPage.module.css";

export default function ScanPage() {
  const params = useParams({ strict: false });
  const eventId = (params?.eventId as string) || "";

  const scanner = useTicketScanner(eventId);
  const camera = useCameraScanner((code) => {
    void scanner.submitCode(code);
  });

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Scan Tickets</h1>
        <p className={styles.subtitle}>
          Check guests in at the door.
        </p>
      </header>

      <Viewfinder
        videoRef={camera.videoRef}
        isActive={camera.isActive}
        error={camera.error}
        onRetry={() => void camera.start()}
      />

      <ScanFeedback
        result={scanner.lastResult}
        isUndoing={scanner.isUndoing}
        onUndo={(ticketId) => void scanner.undo(ticketId)}
      />

      <ManualEntry
        disabled={scanner.isSubmitting}
        onSubmit={scanner.submitCode}
      />

      <RecentScans
        scans={scanner.recentScans}
        isUndoing={scanner.isUndoing}
        onUndo={(ticketId) => void scanner.undo(ticketId)}
      />
    </div>
  );
}
