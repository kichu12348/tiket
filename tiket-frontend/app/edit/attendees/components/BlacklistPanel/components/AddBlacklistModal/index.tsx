import { useState } from "react";
import Modal from "@/components/Modal";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { validatePattern } from "../../functions/blacklistHelpers";
import styles from "./AddBlacklistModal.module.css";

export interface AddBlacklistPayload {
  pattern: string;
  reason?: string;
  scope?: "event" | "organization";
  cancelExistingTickets?: boolean;
}

type BlacklistScope = "event" | "organization";

interface AddBlacklistModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: AddBlacklistPayload) => Promise<void>;
  isSubmitting?: boolean;
}

const SCOPE_OPTIONS: { value: BlacklistScope; title: string; desc: string }[] =
  [
    {
      value: "event",
      title: "This event only",
      desc: "Blocks matching attendees for this event.",
    },
    {
      value: "organization",
      title: "All my events",
      desc: "Blocks matching attendees across your organization.",
    },
  ];

function AddBlacklistModalContent({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting = false,
}: AddBlacklistModalProps) {
  const [pattern, setPattern] = useState("");
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState<BlacklistScope>("event");
  const [cancelExistingTickets, setCancelExistingTickets] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const result = validatePattern(pattern);
    if (!result.isValid) {
      setValidationError(result.error || "Invalid pattern");
      return;
    }

    setValidationError(null);
    await onSubmit({
      pattern: result.normalized,
      reason: reason.trim() || undefined,
      scope,
      cancelExistingTickets,
    });
  };

  const handlePatternChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPattern(e.target.value);
    if (validationError) setValidationError(null);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title="Add to Blacklist"
      width={500}
      className={styles.shell}
      headerClassName={styles.header}
      withoutPadding
    >
      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={`${styles.body} scrollbar`}>
          <p className={styles.intro}>
            Blocked emails and domains can&apos;t register or buy tickets.
          </p>

          <div className={styles.field}>
            <label htmlFor="blacklist-pattern" className={styles.label}>
              Email or Domain Pattern *
            </label>
            <input
              id="blacklist-pattern"
              type="text"
              className={`${styles.input} ${validationError ? styles.inputError : ""}`}
              placeholder="spammer@gmail.com or @example.com"
              value={pattern}
              onChange={handlePatternChange}
              disabled={isSubmitting}
              autoFocus
            />
            {validationError ? (
              <span className={styles.errorText} role="alert">
                {validationError}
              </span>
            ) : (
              <span className={styles.hint}>
                An exact email, or a domain starting with @.
              </span>
            )}
          </div>

          <div className={styles.field}>
            <span className={styles.label} id="blacklist-scope-label">
              Applies to
            </span>
            <RadioGroup
              value={scope}
              onValueChange={(value) => setScope(value as BlacklistScope)}
              aria-labelledby="blacklist-scope-label"
              disabled={isSubmitting}
              className={styles.optionList}
            >
              {SCOPE_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  htmlFor={`blacklist-scope-${option.value}`}
                  className={`${styles.optionRow} ${
                    scope === option.value ? styles.optionRowActive : ""
                  }`}
                >
                  <span className={styles.optionText}>
                    <span className={styles.optionTitle}>{option.title}</span>
                    <span className={styles.optionDesc}>{option.desc}</span>
                  </span>
                  <RadioGroupItem
                    id={`blacklist-scope-${option.value}`}
                    value={option.value}
                  />
                </label>
              ))}
            </RadioGroup>
          </div>

          <div className={styles.field}>
            <label htmlFor="blacklist-reason" className={styles.label}>
              Reason (optional)
            </label>
            <input
              id="blacklist-reason"
              type="text"
              className={styles.input}
              placeholder="e.g. Repeated chargebacks, fraudulent booking, spam"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={isSubmitting}
            />
            <span className={styles.hint}>Only organizers can see this.</span>
          </div>

          <label htmlFor="cancel-existing-tickets" className={styles.optionRow}>
            <span className={styles.optionText}>
              <span className={styles.optionTitle}>
                Cancel existing tickets
              </span>
              <span className={styles.optionDesc}>
                Void any confirmed tickets that match this pattern.
              </span>
            </span>
            <Switch
              id="cancel-existing-tickets"
              checked={cancelExistingTickets}
              onCheckedChange={setCancelExistingTickets}
              disabled={isSubmitting}
            />
          </label>
        </div>

        <div className={styles.footer}>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={styles.primaryBtn}
            disabled={!pattern.trim() || isSubmitting}
          >
            {isSubmitting ? "Blocking..." : "Block & Blacklist"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function AddBlacklistModal(props: AddBlacklistModalProps) {
  return props.isOpen ? <AddBlacklistModalContent {...props} /> : null;
}
