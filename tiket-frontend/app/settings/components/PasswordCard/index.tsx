import { useState } from "react";
import { Lock } from "lucide-react";
import PasswordModal from "./components/PasswordModal";
import styles from "./PasswordCard.module.css";

interface PasswordCardProps {
  hasPassword: boolean;
  email: string;
  onChanged: () => void;
}

export default function PasswordCard({
  hasPassword,
  email,
  onChanged,
}: PasswordCardProps) {
  const [open, setOpen] = useState(false);

  return (
    <section className={styles.card} aria-labelledby="settings-password">
      <h2 id="settings-password" className={styles.title}>
        Password
      </h2>
      <div className={styles.row} data-testid="settings-password">
        <Lock size={18} className={styles.icon} aria-hidden="true" />
        <div className={styles.text}>
          <span className={styles.name}>Account password</span>
          <span className={styles.detail}>
            {hasPassword
              ? "Sign in with your email and password."
              : "You haven't set a password. You can always sign in with an email code."}
          </span>
        </div>
        <button
          type="button"
          className={styles.secondaryBtn}
          onClick={() => setOpen(true)}
          data-testid="settings-password-open"
        >
          {hasPassword ? "Change password" : "Set password"}
        </button>
      </div>
      {open && (
        <PasswordModal
          hasPassword={hasPassword}
          email={email}
          onClose={() => setOpen(false)}
          onSaved={onChanged}
        />
      )}
    </section>
  );
}
