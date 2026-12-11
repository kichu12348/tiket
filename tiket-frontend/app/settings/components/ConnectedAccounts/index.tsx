import { FcGoogle } from "react-icons/fc";
import styles from "./ConnectedAccounts.module.css";

interface ConnectedAccountsProps {
  googleLinked: boolean;
  email: string;
  onUnlink: () => void;
}

export default function ConnectedAccounts({
  googleLinked,
  email,
  onUnlink,
}: ConnectedAccountsProps) {
  return (
    <section className={styles.card} aria-labelledby="settings-accounts">
      <div>
        <h2 id="settings-accounts" className={styles.title}>
          Connected accounts
        </h2>
        <p className={styles.subtitle}>
          Accounts you can use to sign in to Tiket.
        </p>
      </div>
      <div className={styles.row} data-testid="settings-google">
        <FcGoogle size={22} aria-hidden="true" />
        <div className={styles.text}>
          <span className={styles.name}>Google</span>
          <span className={styles.detail}>
            {googleLinked ? email : "Sign in with Google to link it."}
          </span>
        </div>
        <span
          className={googleLinked ? styles.chipLinked : styles.chip}
          data-testid="settings-google-status"
        >
          {googleLinked ? "Linked" : "Not linked"}
        </span>
        {googleLinked && (
          <button
            type="button"
            className={styles.unlinkBtn}
            onClick={onUnlink}
            data-testid="settings-google-unlink"
          >
            Unlink
          </button>
        )}
      </div>
    </section>
  );
}
