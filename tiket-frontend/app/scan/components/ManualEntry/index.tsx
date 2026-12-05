import { useState } from "react";
import { QrCode } from "lucide-react";
import styles from "./ManualEntry.module.css";

interface ManualEntryProps {
  disabled: boolean;
  onSubmit: (code: string) => Promise<boolean>;
}

/** Type a code, or aim a hardware scanner at the field (it types the code and presses Enter). */
export default function ManualEntry({ disabled, onSubmit }: ManualEntryProps) {
  const [code, setCode] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!code.trim() || disabled) return;
    const checkedIn = await onSubmit(code);
    if (checkedIn) setCode("");
  };

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <div className={styles.inputWrapper}>
        <QrCode size={16} className={styles.icon} />
        <input
          className={styles.input}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Enter ticket code"
          aria-label="Ticket code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          disabled={disabled}
          data-testid="scan-code-input"
        />
      </div>
      <button
        type="submit"
        className={styles.submitBtn}
        disabled={disabled || !code.trim()}
        data-testid="scan-submit"
      >
        Check In
      </button>
    </form>
  );
}
