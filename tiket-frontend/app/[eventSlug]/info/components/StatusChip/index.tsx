import styles from "./StatusChip.module.css";

export type ChipTone = "success" | "warning" | "danger" | "info" | "neutral";

interface StatusChipProps {
  label: string;
  tone: ChipTone;
  testId?: string;
}

export default function StatusChip({ label, tone, testId }: StatusChipProps) {
  return (
    <span className={`${styles.chip} ${styles[tone]}`} data-testid={testId}>
      {label}
    </span>
  );
}
