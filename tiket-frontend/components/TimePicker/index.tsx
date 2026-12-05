import { useEffect, useRef, useState } from "react";
import type { FocusEvent } from "react";
import { clampToMin, isBeforeMinute } from "@/lib/dateTime";
import { Popover as PopoverPrimitive } from "radix-ui";
import styles from "./TimePicker.module.css";
import { cn } from "@/lib/utils";
import { useTimeSegments } from "@/hooks/useTimeSegments";
import TimeSegment from "./components/TimeSegment";
import { buildTimeOptions } from "./functions/timeSegments";

interface TimePickerProps {
  date: string; // ISO string
  onChange: (date: string) => void;
  disabled?: boolean;
  placeholder?: string;
  /** Times before this moment are disabled and typed values snap up to it. */
  minDate?: string;
}

const TIME_OPTIONS = buildTimeOptions();

export default function TimePicker({
  date,
  onChange,
  disabled = false,
  placeholder = "--:-- --",
  minDate,
}: TimePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const fieldRef = useRef<HTMLDivElement>(null);
  const selectedItem = useRef<HTMLButtonElement | null>(null);

  const hasDate = Boolean(date && !isNaN(new Date(date).getTime()));
  const selectedDate = hasDate ? new Date(date) : new Date();
  const isDisabled = disabled || !hasDate;

  const { parts, display, registerSegment, handleKeyDown, handleBlur } =
    useTimeSegments({
      date: selectedDate,
      onChange: (next) => onChange(next.toISOString()),
    });

  const selectedHour = selectedDate.getHours();
  const selectedMinute = selectedDate.getMinutes() < 30 ? 0 : 30;

  // Keep the highlighted list entry in view while open, including after typing.
  useEffect(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(() => {
      selectedItem.current?.scrollIntoView({
        block: "center",
        behavior: "instant",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [isOpen, selectedHour, selectedMinute]);

  const isOptionBeforeMin = (h: number, m: number) => {
    if (!minDate) return false;
    const option = new Date(selectedDate);
    option.setHours(h, m, 0, 0);
    return isBeforeMinute(option, minDate);
  };

  // Typed values are only checked once the user leaves the field, so a
  // half-typed hour is not snapped while typing.
  const handleFieldBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (
      !minDate ||
      fieldRef.current?.contains(e.relatedTarget as Node | null)
    ) {
      return;
    }
    const clamped = clampToMin(selectedDate.toISOString(), minDate);
    if (clamped !== selectedDate.toISOString()) onChange(clamped);
  };

  const handleSelect = (h: number, m: number) => {
    const newDate = new Date(selectedDate);
    newDate.setHours(h);
    newDate.setMinutes(m);
    onChange(newDate.toISOString());
    setIsOpen(false);
  };

  if (isDisabled) {
    return (
      <div className={styles.field} data-empty={!hasDate} data-disabled="true">
        {hasDate
          ? `${display.hour}:${display.minute} ${display.period}`
          : placeholder}
      </div>
    );
  }

  return (
    <PopoverPrimitive.Root open={isOpen} onOpenChange={setIsOpen}>
      <PopoverPrimitive.Anchor asChild>
        <div
          ref={fieldRef}
          className={styles.field}
          role="group"
          aria-label="Time"
          onClick={() => setIsOpen(true)}
          onBlur={handleFieldBlur}
        >
          <TimeSegment
            label="Hour"
            text={display.hour}
            valueNow={parts.hour12}
            valueMin={1}
            valueMax={12}
            segmentRef={registerSegment("hour")}
            onKeyDown={(e) => handleKeyDown("hour", e)}
            onBlur={() => handleBlur("hour")}
          />
          <span className={styles.separator} aria-hidden="true">
            :
          </span>
          <TimeSegment
            label="Minute"
            text={display.minute}
            valueNow={parts.minute}
            valueMin={0}
            valueMax={59}
            segmentRef={registerSegment("minute")}
            onKeyDown={(e) => handleKeyDown("minute", e)}
            onBlur={() => handleBlur("minute")}
          />
          <span className={styles.space} aria-hidden="true" />
          <TimeSegment
            label="AM or PM"
            text={display.period}
            segmentRef={registerSegment("period")}
            onKeyDown={(e) => handleKeyDown("period", e)}
            onBlur={() => handleBlur("period")}
          />
        </div>
      </PopoverPrimitive.Anchor>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          className={cn(styles.popover, "scrollbar")}
          align="start"
          side="bottom"
          sideOffset={6}
          // Keep focus on the field so typing keeps working while the list is open.
          onOpenAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            if (fieldRef.current?.contains(e.target as Node))
              e.preventDefault();
          }}
        >
          <div className={styles.scrollArea}>
            {TIME_OPTIONS.map((t) => {
              const isSelected = t.h === selectedHour && t.m === selectedMinute;
              return (
                <button
                  key={`${t.h}:${t.m}`}
                  type="button"
                  className={`${styles.timeItem} ${
                    isSelected ? styles.selectedItem : ""
                  }`}
                  ref={isSelected ? selectedItem : null}
                  disabled={isOptionBeforeMin(t.h, t.m)}
                  onClick={() => handleSelect(t.h, t.m)}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
