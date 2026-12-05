import type { KeyboardEvent } from "react";
import styles from "./TimeSegment.module.css";

interface TimeSegmentProps {
  label: string;
  text: string;
  valueNow?: number;
  valueMin?: number;
  valueMax?: number;
  segmentRef: (el: HTMLSpanElement | null) => void;
  onKeyDown: (e: KeyboardEvent<HTMLSpanElement>) => void;
  onBlur: () => void;
}

export default function TimeSegment({
  label,
  text,
  valueNow,
  valueMin,
  valueMax,
  segmentRef,
  onKeyDown,
  onBlur,
}: TimeSegmentProps) {
  return (
    <span
      ref={segmentRef}
      className={styles.segment}
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuenow={valueNow}
      aria-valuemin={valueMin}
      aria-valuemax={valueMax}
      aria-valuetext={text}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      {text}
    </span>
  );
}
