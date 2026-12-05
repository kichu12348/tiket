import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import {
  SEGMENT_ORDER,
  pad2,
  stepHour,
  stepMinute,
  to24Hour,
  toTimeParts,
  togglePeriod,
  typeHourDigit,
  typeMinuteDigit,
} from "@/components/TimePicker/functions/timeSegments";
import type {
  TimeParts,
  TimePeriod,
  TimeSegmentName,
} from "@/components/TimePicker/functions/timeSegments";

interface UseTimeSegmentsOptions {
  date: Date;
  onChange: (date: Date) => void;
}

interface SegmentBuffer {
  segment: TimeSegmentName;
  text: string;
}

/**
 * Keyboard editing for a 12-hour hour / minute / AM-PM field. Every edit is
 * clamped to a valid time, so the value can never be 13:76.
 */
export function useTimeSegments({ date, onChange }: UseTimeSegmentsOptions) {
  const parts = toTimeParts(date);
  const segmentRefs = useRef<Partial<Record<TimeSegmentName, HTMLElement>>>({});
  const [buffer, setBuffer] = useState<SegmentBuffer>({
    segment: "hour",
    text: "",
  });

  const bufferFor = (segment: TimeSegmentName): string =>
    buffer.segment === segment ? buffer.text : "";

  const registerSegment =
    (segment: TimeSegmentName) => (el: HTMLElement | null) => {
      if (el) segmentRefs.current[segment] = el;
      else delete segmentRefs.current[segment];
    };

  const focusSegment = (segment: TimeSegmentName | undefined) => {
    if (segment) segmentRefs.current[segment]?.focus();
  };

  const neighbour = (segment: TimeSegmentName, offset: 1 | -1) =>
    SEGMENT_ORDER[SEGMENT_ORDER.indexOf(segment) + offset];

  const commit = (next: TimeParts) => {
    const updated = new Date(date);
    updated.setHours(to24Hour(next.hour12, next.period), next.minute);
    onChange(updated);
  };

  const setPeriod = (period: TimePeriod) => {
    if (period !== parts.period) commit({ ...parts, period });
  };

  const handleDigit = (segment: TimeSegmentName, digit: string) => {
    if (segment === "period") return;

    const result =
      segment === "hour"
        ? typeHourDigit(parts, bufferFor("hour"), digit)
        : typeMinuteDigit(parts, bufferFor("minute"), digit);

    setBuffer({ segment, text: result.buffer });
    if (result.parts !== parts) commit(result.parts);
    if (!result.advance) return;

    let target = neighbour(segment, 1);
    if (result.carry) {
      const carried = typeMinuteDigit(result.parts, "", result.carry);
      setBuffer({ segment: "minute", text: carried.buffer });
      commit(carried.parts);
      if (carried.advance) target = "period";
    }
    focusSegment(target);
  };

  const step = (segment: TimeSegmentName, delta: 1 | -1) => {
    setBuffer({ segment, text: "" });
    if (segment === "hour") {
      commit({ ...parts, hour12: stepHour(parts.hour12, delta) });
    } else if (segment === "minute") {
      commit({ ...parts, minute: stepMinute(parts.minute, delta) });
    } else {
      commit({ ...parts, period: togglePeriod(parts.period) });
    }
  };

  const handleKeyDown = (
    segment: TimeSegmentName,
    e: KeyboardEvent<HTMLElement>,
  ) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const { key } = e;

    if (/^[0-9]$/.test(key)) {
      e.preventDefault();
      handleDigit(segment, key);
      return;
    }

    const letter = key.length === 1 ? key.toLowerCase() : "";
    if (letter === "a" || letter === "p") {
      e.preventDefault();
      setPeriod(letter === "a" ? "AM" : "PM");
      return;
    }

    switch (key) {
      case "ArrowUp":
        e.preventDefault();
        step(segment, 1);
        break;
      case "ArrowDown":
        e.preventDefault();
        step(segment, -1);
        break;
      case "ArrowLeft":
        e.preventDefault();
        focusSegment(neighbour(segment, -1));
        break;
      case "ArrowRight":
      case ":":
        e.preventDefault();
        focusSegment(neighbour(segment, 1));
        break;
      case "Backspace":
      case "Delete":
        e.preventDefault();
        setBuffer({ segment, text: "" });
        break;
    }
  };

  // Leaving a segment drops its half-typed digits.
  const handleBlur = (segment: TimeSegmentName) => {
    setBuffer((prev) =>
      prev.segment === segment ? { segment, text: "" } : prev,
    );
  };

  return {
    parts,
    display: {
      // A lone "0" is pending: the hour is not valid until a second digit.
      hour: bufferFor("hour") === "0" ? "00" : pad2(parts.hour12),
      minute: pad2(parts.minute),
      period: parts.period,
    },
    registerSegment,
    handleKeyDown,
    handleBlur,
  };
}
