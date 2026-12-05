import { Camera } from "lucide-react";
import styles from "./Viewfinder.module.css";

interface ViewfinderProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isActive: boolean;
  error: string | null;
  onRetry: () => void;
}

export default function Viewfinder({
  videoRef,
  isActive,
  error,
  onRetry,
}: ViewfinderProps) {
  return (
    <div className={styles.viewfinder} data-testid="scan-viewfinder">
      <video
        ref={videoRef}
        className={styles.video}
        autoPlay
        playsInline
        muted
      />

      {isActive ? (
        <div className={styles.frame} aria-hidden="true" />
      ) : (
        <div className={styles.standby}>
          <Camera size={28} className={styles.standbyIcon} />
          <p className={styles.standbyText}>
            {error ?? "Starting the camera..."}
          </p>
          {error && (
            <button
              type="button"
              className={styles.retryBtn}
              onClick={onRetry}
              data-testid="scan-retry-camera"
            >
              Try again
            </button>
          )}
        </div>
      )}
    </div>
  );
}
