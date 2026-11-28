import React, { useState } from "react";
import type { OrderLedgerRow } from "@/hooks/useFinanceManagement";
import { formatMoney } from "@/lib/money";
import { validateManualRefundInput } from "@/lib/validators/finance.validator";
import Modal from "@/components/Modal";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import styles from "./ManualRefundModal.module.css";

export interface ManualRefundModalProps {
  order: OrderLedgerRow | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (
    orderId: string,
    amountPaise: number,
    reason: string,
  ) => Promise<boolean>;
}

interface ManualRefundFormProps {
  order: OrderLedgerRow;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (
    orderId: string,
    amountPaise: number,
    reason: string,
  ) => Promise<boolean>;
}

function ManualRefundForm({
  order,
  isSubmitting,
  onClose,
  onSubmit,
}: ManualRefundFormProps) {
  const [amountRupees, setAmountRupees] = useState<string>(
    (order.remainingRefundablePaise / 100).toFixed(2),
  );
  const [reason, setReason] = useState<string>("");
  const [errors, setErrors] = useState<{ amount?: string; reason?: string }>(
    {},
  );

  const handleSetFull = () => {
    setAmountRupees((order.remainingRefundablePaise / 100).toFixed(2));
    setErrors((prev) => ({ ...prev, amount: undefined }));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateManualRefundInput(
      amountRupees,
      order.remainingRefundablePaise,
      reason,
    );
    if (!result.success || !result.amountPaise || !result.reason) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    await onSubmit(order.orderId, result.amountPaise, result.reason);
  };

  return (
    <form onSubmit={handleFormSubmit} className={styles.form}>
      <div className={`${styles.body} scrollbar`}>
        <div className={styles.orderSummary}>
          <div className={styles.summaryRow}>
            <span className={styles.summaryLabel}>Attendee</span>
            <span className={styles.summaryValue}>
              {order.buyerName} ({order.buyerEmail})
            </span>
          </div>
          <div className={styles.summaryRow}>
            <span className={styles.summaryLabel}>Order Paid</span>
            <span className={styles.summaryMono}>
              {formatMoney(order.totalPaidPaise)}
            </span>
          </div>
          <div className={styles.summaryRow}>
            <span className={styles.summaryLabel}>Already Refunded / Queued</span>
            <span className={styles.summaryMono}>
              {formatMoney(order.activeRefundsPaise)}
            </span>
          </div>
          <div className={styles.summaryRow}>
            <span className={styles.summaryLabel}>Remaining Refundable</span>
            <span
              className={styles.summaryHighlight}
              data-testid="manual-refund-remaining"
            >
              {formatMoney(order.remainingRefundablePaise)}
            </span>
          </div>
        </div>

        <div className={styles.formGroup}>
          <div className={styles.labelRow}>
            <label
              htmlFor="manual-refund-amount-input"
              className={styles.label}
            >
              Refund Amount (INR) <span className={styles.required}>*</span>
            </label>
            <button
              type="button"
              className={styles.fullBtn}
              onClick={handleSetFull}
              disabled={isSubmitting}
              data-testid="manual-refund-full-btn"
            >
              Full Remaining
            </button>
          </div>
          <Input
            id="manual-refund-amount-input"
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
            data-testid="manual-refund-amount-input"
          />
          {errors.amount && (
            <span className={styles.errorText} role="alert">
              {errors.amount}
            </span>
          )}
        </div>

        <div className={styles.formGroup}>
          <label htmlFor="manual-refund-reason-input" className={styles.label}>
            Refund Reason <span className={styles.required}>*</span>
          </label>
          <Input
            id="manual-refund-reason-input"
            type="text"
            placeholder="e.g. Attendee requested cancellation or partial adjustment"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (errors.reason) {
                setErrors((prev) => ({ ...prev, reason: undefined }));
              }
            }}
            disabled={isSubmitting}
            className={errors.reason ? styles.inputError : ""}
            data-testid="manual-refund-reason-input"
          />
          {errors.reason && (
            <span className={styles.errorText} role="alert">
              {errors.reason}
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
          data-testid="manual-refund-submit-btn"
        >
          {isSubmitting ? "Queueing Refund..." : "Issue Refund"}
        </Button>
      </div>
    </form>
  );
}

export default function ManualRefundModal({
  order,
  isSubmitting,
  onClose,
  onSubmit,
}: ManualRefundModalProps) {
  return (
    <Modal
      isOpen={Boolean(order)}
      onClose={onClose}
      title="Issue Order Refund"
      width={460}
    >
      {order && (
        <ManualRefundForm
          key={order.orderId}
          order={order}
          isSubmitting={isSubmitting}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      )}
    </Modal>
  );
}
