import { Controller } from "react-hook-form";
import { CalendarIcon } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import TimePicker from "@/components/TimePicker";
import { format } from "date-fns";
import { getDateTimeMode } from "@/types/form";
import type { FieldRendererProps } from "../../../types";
import { DEFAULT_TIME, isoToTime, timeToIso } from "./functions/timeValue";
import styles from "./DateTimeField.module.css";

export default function DateTimeField({
  field,
  control,
  error,
}: FieldRendererProps) {
  const mode = getDateTimeMode(field.options);
  const isTimeOnly = mode === "time";
  const showDate = mode !== "time";
  const showTime = mode !== "date";
  return (
    <Controller
      name={field.id}
      control={control}
      defaultValue=""
      render={({ field: f }) => {
        const currentDate = !isTimeOnly && f.value ? new Date(f.value) : null;
        const validDate =
          currentDate && !isNaN(currentDate.getTime()) ? currentDate : null;
        const handleDateSelect = (newDate: Date | undefined) => {
          if (!newDate) return;
          const baseDate = validDate ? new Date(validDate) : new Date();
          baseDate.setFullYear(
            newDate.getFullYear(),
            newDate.getMonth(),
            newDate.getDate(),
          );
          f.onChange(baseDate.toISOString());
        };
        const timeDate = isTimeOnly
          ? f.value
            ? timeToIso(f.value)
            : ""
          : (validDate?.toISOString() ?? "");
        return (
          <div
            className={styles.pickersBox}
            data-error={error ? "true" : undefined}
          >
            {showDate && (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className={styles.datePickerBtn}
                    data-empty={!validDate}
                  >
                    <CalendarIcon size={16} className={styles.icon} />
                    {validDate ? (
                      format(validDate, "MMM d, yyyy")
                    ) : (
                      <span className={styles.placeholder}>Pick a date</span>
                    )}
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0 z-[9999]" align="start">
                  <Calendar
                    mode="single"
                    selected={validDate || undefined}
                    onSelect={handleDateSelect}
                  />
                </PopoverContent>
              </Popover>
            )}
            {showTime &&
              (isTimeOnly && !f.value ? (
                <button
                  type="button"
                  className={styles.timeStartBtn}
                  onClick={() => f.onChange(DEFAULT_TIME)}
                >
                  Select time
                </button>
              ) : (
                <TimePicker
                  date={timeDate}
                  placeholder="Select time"
                  onChange={(iso) =>
                    f.onChange(isTimeOnly ? isoToTime(iso) : iso)
                  }
                />
              ))}
          </div>
        );
      }}
    />
  );
}
