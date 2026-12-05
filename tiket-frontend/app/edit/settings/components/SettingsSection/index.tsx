import { useId } from "react";
import type { ReactNode } from "react";
import styles from "./SettingsSection.module.css";

interface SettingsSectionProps {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

export default function SettingsSection({
  title,
  description,
  children,
  footer,
}: SettingsSectionProps) {
  const headingId = useId();

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <header className={styles.header}>
        <h2 id={headingId} className={styles.title}>
          {title}
        </h2>
        <p className={styles.description}>{description}</p>
      </header>

      <div className={styles.body}>{children}</div>

      {footer && <footer className={styles.footer}>{footer}</footer>}
    </section>
  );
}
