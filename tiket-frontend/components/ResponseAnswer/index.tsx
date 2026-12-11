import styles from "./ResponseAnswer.module.css";

interface ResponseAnswerProps {
  /** A text answer, or the selected options of a Multi Select question. */
  value: string | string[];
  /** Shown when there is no answer. */
  emptyLabel: string;
}

/** Renders a registration answer: a list for several options, text otherwise. */
export default function ResponseAnswer({
  value,
  emptyLabel,
}: ResponseAnswerProps) {
  if (Array.isArray(value)) {
    if (value.length === 0) return <>{emptyLabel}</>;
    return (
      <ul className={styles.list}>
        {value.map((item, index) => (
          <li key={`${item}-${index}`} className={styles.item}>
            {item}
          </li>
        ))}
      </ul>
    );
  }
  return <>{value || emptyLabel}</>;
}
