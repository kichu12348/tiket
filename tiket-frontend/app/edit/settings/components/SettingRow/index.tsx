import type { ReactNode } from "react";
import styles from "./SettingRow.module.css";

interface SettingRowProps {
  title: string;
  description: string;
  /** id of the control, so clicking the title focuses or toggles it. */
  controlId?: string;
  /** Put the control under the text on small screens. */
  stackOnMobile?: boolean;
  children: ReactNode;
}

export default function SettingRow({
  title,
  description,
  controlId,
  stackOnMobile = false,
  children,
}: SettingRowProps) {
  return (
    <div className={styles.row} data-stack={stackOnMobile}>
      <div className={styles.text}>
        {controlId ? (
          <label htmlFor={controlId} className={styles.title}>
            {title}
          </label>
        ) : (
          <span className={styles.title}>{title}</span>
        )}
        <span className={styles.description}>{description}</span>
      </div>
      <div className={styles.control}>{children}</div>
    </div>
  );
}
