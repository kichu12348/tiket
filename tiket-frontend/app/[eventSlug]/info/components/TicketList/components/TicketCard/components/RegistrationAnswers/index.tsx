import type { RegistrationAnswer } from "@/types/registration";
import styles from "./RegistrationAnswers.module.css";

interface RegistrationAnswersProps {
  answers: RegistrationAnswer[];
}

export default function RegistrationAnswers({
  answers,
}: RegistrationAnswersProps) {
  if (answers.length === 0) return null;
  return (
    <dl className={styles.list} data-testid="registration-answers">
      {answers.map((answer) => (
        <div key={answer.fieldId} className={styles.row}>
          <dt className={styles.label}>{answer.label}</dt>
          <dd className={styles.value}>{answer.value}</dd>
        </div>
      ))}
    </dl>
  );
}
