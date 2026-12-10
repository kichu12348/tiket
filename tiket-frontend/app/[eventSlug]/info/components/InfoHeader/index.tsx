import { useRouter, useCanGoBack, useNavigate } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import styles from "./InfoHeader.module.css";
import buttonStyles from "../../InfoButtons.module.css";

interface InfoHeaderProps {
  title: string;
  eventSlug: string;
  coverUrl: string | null;
  /** One line, e.g. "Saturday, January 10 · 3:30 PM - 11:30 PM". */
  scheduleLabel: string;
}

export default function InfoHeader({
  title,
  eventSlug,
  coverUrl,
  scheduleLabel,
}: InfoHeaderProps) {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const navigate = useNavigate();

  const handleBack = () => {
    if (canGoBack) router.history.back();
    else navigate({ to: "/home" });
  };

  return (
    <header className={styles.header}>
      <button
        // to="/$eventSlug"
        // params={{ eventSlug }}
        onClick={handleBack}
        className={`${styles.back} ${buttonStyles.secondary}`}
        data-testid="back-to-event"
      >
        <ChevronLeft size={18} aria-hidden="true" />
        back
      </button>
      <div className={styles.titleRow}>
        {coverUrl && <img src={coverUrl} alt="" className={styles.cover} />}
        <div className={styles.text}>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.schedule}>{scheduleLabel}</p>
        </div>
      </div>
    </header>
  );
}
