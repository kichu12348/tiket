import type { OrganizerBankAccount } from "@/types/commerce";
import { Landmark, AlertCircle, Plus, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import styles from "./BankAccountCard.module.css";

export interface BankAccountCardProps {
  eventId?: string;
  bankAccount?: OrganizerBankAccount | null;
  initialAccount?: OrganizerBankAccount | null;
  onOpenModal?: () => void;
  onUpdated?: () => void;
}

function maskAccountNumber(acc: string): string {
  const trimmed = acc.trim();
  if (trimmed.length <= 4) return trimmed;
  const last4 = trimmed.slice(-4);
  return `•••• •••• ${last4}`;
}

export default function BankAccountCard({
  bankAccount,
  initialAccount,
  onOpenModal,
}: BankAccountCardProps) {
  const account = bankAccount || initialAccount || null;
  const isConfigured = Boolean(
    account?.accountHolderName &&
    (account?.configured || account?.accountNumber),
  );

  if (!isConfigured) {
    return (
      <div className={styles.card} data-testid="bank-unconnected-card">
        <div className={`${styles.iconWrapper} ${styles.iconWarning}`}>
          <AlertCircle size={18} />
        </div>
        <div className={styles.info}>
          <span className={styles.primary}>No bank account yet</span>
          <span className={styles.secondary}>
            Add one to withdraw your earnings.
          </span>
        </div>
        <Button
          type="button"
          className={styles.primaryBtn}
          onClick={onOpenModal}
          data-testid="add-bank-btn"
        >
          <Plus size={15} />
          <span>Add Bank Account</span>
        </Button>
      </div>
    );
  }

  const maskedNumber =
    account?.maskedAccountNumber ||
    (account?.accountNumber
      ? maskAccountNumber(account.accountNumber)
      : "•••• •••• —");
  const accountType = account?.accountType === "saving" ? "Savings" : "Current";

  return (
    <div className={styles.card} data-testid="bank-connected-card">
      <div className={styles.iconWrapper}>
        <Landmark size={18} />
      </div>
      <div className={styles.info}>
        <span className={styles.label}>Payouts go to</span>
        <span className={styles.primary}>
          {account?.bankName || "Bank account"} · {maskedNumber}
        </span>
        <span className={styles.secondary}>
          {account?.accountHolderName} · {accountType}
        </span>
      </div>
      <Button
        type="button"
        variant="secondary"
        className={styles.secondaryBtn}
        onClick={onOpenModal}
        aria-label="Edit bank details"
        data-testid="edit-bank-btn"
      >
        <Pencil size={13} />
        <span>Edit</span>
      </Button>
    </div>
  );
}
