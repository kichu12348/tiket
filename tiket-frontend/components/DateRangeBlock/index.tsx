import DatePicker from "../DatePicker";
import TimePicker from "../TimePicker";
import TimezonePicker from "../TimezonePicker";
import styles from "./DateRangeBlock.module.css";
import { clampToMin, isBeforeMinute } from "@/lib/dateTime";

interface DateRangeBlockProps {
  startDate: string;
  endDate: string;
  timezone?: string;
  timezonePickerDisabled?: boolean;
  hideTimezone?: boolean;
  onStartDateChange: (date: string) => void;
  onEndDateChange: (date: string) => void;
  onTimezoneChange?: (tz: string) => void;
}

export default function DateRangeBlock({
  startDate,
  endDate,
  timezone = "UTC",
  timezonePickerDisabled = false,
  hideTimezone = false,
  onStartDateChange,
  onEndDateChange,
  onTimezoneChange,
}: DateRangeBlockProps) {
  // The end can never sit before the start: show the start instead.
  const endValue = clampToMin(endDate, startDate);

  const handleStartChange = (date: string) => {
    onStartDateChange(date);
    if (isBeforeMinute(endDate, date)) onEndDateChange(date);
  };

  const handleEndDayChange = (date: string) =>
    onEndDateChange(clampToMin(date, startDate));

  return (
    <div className={styles.root}>
      <div
        className={`${styles.block} ${hideTimezone ? styles.noTimezone : ""}`}
      >
        {/* Left: timeline + inputs */}
        <div className={styles.inputsWrapper}>
          {/* Vertical connector */}
          <div className={styles.timeConnector}>
            <div className={styles.dotFilled}></div>
            <div className={styles.line}></div>
            <div className={styles.dotEmpty}></div>
          </div>

          {/* Start / End rows */}
          <div className={styles.rows}>
            <div className={styles.row}>
              <span className={styles.label}>Start</span>
              <div className={styles.pickersBox}>
                <DatePicker date={startDate} onChange={handleStartChange} />
                <TimePicker date={startDate} onChange={handleStartChange} />
              </div>
            </div>

            <div className={styles.row}>
              <span className={styles.label}>End</span>
              <div className={styles.pickersBox}>
                <DatePicker
                  date={endValue}
                  minDate={startDate}
                  onChange={handleEndDayChange}
                />
                <TimePicker
                  date={endValue}
                  minDate={startDate}
                  onChange={onEndDateChange}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: timezone picker */}
        {!hideTimezone && onTimezoneChange && (
          <div className={styles.timezoneCol}>
            <TimezonePicker
              value={timezone}
              onChange={onTimezoneChange}
              disabled={timezonePickerDisabled}
            />
          </div>
        )}
      </div>
    </div>
  );
}
