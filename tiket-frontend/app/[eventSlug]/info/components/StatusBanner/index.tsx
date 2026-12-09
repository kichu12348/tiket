import { CheckCircle2, Clock, Info, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { RegistrationStatus } from "@/types/registration";
import {
  getStatusCopy,
  type StatusTone,
} from "../../functions/getStatusCopy";
import styles from "./StatusBanner.module.css";

interface StatusBannerProps {
  status: RegistrationStatus;
  hasPaidOrder: boolean;
}

const ICONS: Record<StatusTone, LucideIcon> = {
  success: CheckCircle2,
  warning: Clock,
  danger: XCircle,
  info: Info,
};

export default function StatusBanner({
  status,
  hasPaidOrder,
}: StatusBannerProps) {
  const copy = getStatusCopy(status, hasPaidOrder);
  const Icon = ICONS[copy.tone];
  return (
    <section
      className={`${styles.banner} ${styles[copy.tone]}`}
      aria-label="Registration status"
      data-testid="registration-status"
      data-status={status}
    >
      <Icon className={styles.icon} size={20} aria-hidden="true" />
      <div className={styles.copy}>
        <h2 className={styles.title}>{copy.title}</h2>
        <p className={styles.text}>{copy.text}</p>
      </div>
    </section>
  );
}
