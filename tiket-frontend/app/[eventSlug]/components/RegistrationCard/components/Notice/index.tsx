import type { LucideIcon } from "lucide-react";
import styles from "./Notice.module.css";

interface NoticeProps {
  Icon: LucideIcon;
  title: string;
  text: string;
}

export default function Notice({ Icon, title, text }: NoticeProps) {
  return (
    <div className={styles.notice}>
      <Icon className={styles.icon} aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{text}</p>
      </div>
    </div>
  );
}