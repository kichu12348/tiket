import { FiCalendar, FiDownload } from "react-icons/fi";
import {
  buildGoogleCalendarUrl,
  downloadIcsFile,
  type CalendarEventInput,
} from "@/lib/calendar";
import styles from "./CalendarButtons.module.css";

interface CalendarButtonsProps {
  event: CalendarEventInput;
}

/**
 * Calendar links are built in the click handlers, so the Google URL and the
 * .ics file are generated in the browser and never during server rendering.
 */
export default function CalendarButtons({ event }: CalendarButtonsProps) {
  const handleGoogleCalendar = () => {
    window.open(buildGoogleCalendarUrl(event), "_blank", "noopener,noreferrer");
  };

  const handleDownloadIcs = () => {
    downloadIcsFile(event);
  };

  return (
    <div className={styles.wrapper} data-testid="calendar-buttons">
      <button
        type="button"
        onClick={handleGoogleCalendar}
        data-testid="add-to-google-calendar-btn"
        className={styles.button}
      >
        <FiCalendar size={14} />
        <span>Add to Google Calendar</span>
      </button>
      <button
        type="button"
        onClick={handleDownloadIcs}
        data-testid="download-ics-btn"
        className={styles.button}
      >
        <FiDownload size={14} />
        <span>Download .ics</span>
      </button>
    </div>
  );
}
