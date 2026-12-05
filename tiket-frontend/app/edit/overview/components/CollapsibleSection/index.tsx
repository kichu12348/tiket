import { useState } from "react";
import { ChevronDown } from "lucide-react";
import styles from "./CollapsibleSection.module.css";

interface CollapsibleSectionProps {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

/** A titled row that reveals optional detail on demand. */
export default function CollapsibleSection({
  title,
  defaultOpen = false,
  children,
}: CollapsibleSectionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <section className={styles.section}>
      <button
        type="button"
        className={styles.toggle}
        onClick={() => setIsOpen((previous) => !previous)}
        aria-expanded={isOpen}
      >
        <span className={styles.title}>{title}</span>
        <ChevronDown
          size={18}
          className={isOpen ? styles.chevronOpen : styles.chevron}
        />
      </button>
      {isOpen && <div className={styles.content}>{children}</div>}
    </section>
  );
}
