import React, { useState } from "react";
import type { OrganizerBankAccount } from "@/types/commerce";
import { formatMoney } from "@/lib/money";
import { validateWithdrawalInput } from "@/lib/validators/finance.validator";
import Modal from "@/components/Modal";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Landmark } from "lucide-react";
import styles from "./WithdrawModal.module.css";

export interface WithdrawModalProps {
  isOpen: boolean;
  availableToWithdrawPaise: number;
  bankAccount: OrganizerBankAccount | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (amountPaise: number, notes?: string) => Promise<boolean>;
}

interface WithdrawModalFormProps {
  availableToWithdrawPaise: number;
  bankAccount: OrganizerBankAccount | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (amountPaise: number, notes?: string) => Promise<boolean>;
}

function WithdrawModalForm({
  availableToWithdrawPaise,
  bankAccount,
  isSubmitting,
  onClose,
  onSubmit,
}: WithdrawModalFormProps) {
  const [amountRupees, setAmountRupees] = useState<string>(
    availableToWithdrawPaise > 0
      ? (availableToWithdrawPaise / 100).toFixed(2)
      : "",
  );
  const [notes, setNotes] = useState<string>("");
  const [errors, setErrors] = useState<{ amount?: string; notes?: string }>({});

  const handleSetMax = () => {
    setAmountRupees((availableToWithdrawPaise / 100).toFixed(2));
    setErrors((prev) => ({ ...prev, amount: undefined }));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateWithdrawalInput(
      amountRupees,
      availableToWithdrawPaise,
      notes,
    );
    if (!result.success || !result.amountPaise) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    await onSubmit(result.amountPaise, result.notes);
  };

  return (
    <form onSubmit={handleFormSubmit} className={styles.form}>
      <div className={`${styles.body} scrollbar`}>
        <div className={styles.balanceBanner}>
          <span className={styles.balanceLabel}>Available to Withdraw</span>
          <span
            className={styles.balanceValue}
            data-testid="withdraw-available-balance"
          >
            {formatMoney(availableToWithdrawPaise)}
          </span>
        </div>

        {bankAccount && (
          <div className={styles.bankSummary}>
            <Landmark size={16} className={styles.bankIcon} />
            <div className={styles.bankDetails}>
              <span className={styles.bankTitle}>
                {bankAccount.bankName} ·{" "}
                {bankAccount.maskedAccountNumber || bankAccount.accountNumber}
              </span>
              <span className={styles.bankMeta}>
                {bankAccount.accountHolderName} · {bankAccount.ifscCode}
              </span>
            </div>
          </div>
        )}

        <div className={styles.formGroup}>
          <div className={styles.labelRow}>
            <label htmlFor="withdraw-amount-input" className={styles.label}>
              Withdrawal Amount (INR) <span className={styles.required}>*</span>
            </label>
            <button
              type="button"
              className={styles.maxBtn}
              onClick={handleSetMax}
              disabled={isSubmitting || availableToWithdrawPaise <= 0}
              data-testid="withdraw-max-btn"
            >
              Use Max
            </button>
          </div>
          <Input
            id="withdraw-amount-input"
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            value={amountRupees}
            onChange={(e) => {
              setAmountRupees(e.target.value);
              if (errors.amount) {
                setErrors((prev) => ({ ...prev, amount: undefined }));
              }
            }}
            disabled={isSubmitting}
            className={`${styles.monoInput} ${errors.amount ? styles.inputError : ""}`}
            data-testid="withdraw-amount-input"
          />
          {errors.amount && (
            <span className={styles.errorText} role="alert">
              {errors.amount}
            </span>
          )}
        </div>

        <div className={styles.formGroup}>
          <label htmlFor="withdraw-notes-input" className={styles.label}>
            Notes (Optional)
          </label>
          <Input
            id="withdraw-notes-input"
            type="text"
            placeholder="e.g. First batch event payout"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              if (errors.notes) {
                setErrors((prev) => ({ ...prev, notes: undefined }));
              }
            }}
            disabled={isSubmitting}
            className={errors.notes ? styles.inputError : ""}
            data-testid="withdraw-notes-input"
          />
          {errors.notes && (
            <span className={styles.errorText} role="alert">
              {errors.notes}
            </span>
          )}
        </div>
      </div>

      <div className={styles.footer}>
        <Button
          type="button"
          variant="secondary"
          className={styles.cancelBtn}
          onClick={onClose}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          className={styles.submitBtn}
          disabled={isSubmitting}
          data-testid="withdraw-submit-btn"
        >
          {isSubmitting ? "Submitting..." : "Request Withdrawal"}
        </Button>
      </div>
    </form>
  );
}

export default function WithdrawModal({
  isOpen,
  availableToWithdrawPaise,
  bankAccount,
  isSubmitting,
  onClose,
  onSubmit,
}: WithdrawModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Withdraw Funds"
      width={460}
    >
      {isOpen && (
        <WithdrawModalForm
          key={`${availableToWithdrawPaise}`}
          availableToWithdrawPaise={availableToWithdrawPaise}
          bankAccount={bankAccount}
          isSubmitting={isSubmitting}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      )}
    </Modal>
  );
}
