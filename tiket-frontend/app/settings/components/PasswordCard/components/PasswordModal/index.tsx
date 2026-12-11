import type { FormEvent } from "react";
import { Loader2 } from "lucide-react";
import Modal from "@/components/Modal";
import { usePasswordForm } from "@/hooks/usePasswordForm";
import type { PasswordField } from "@/lib/validators/password";
import styles from "./PasswordModal.module.css";

interface PasswordModalProps {
  hasPassword: boolean;
  email: string;
  onClose: () => void;
  onSaved: () => void;
}

const TITLES = {
  set: "Set a password",
  change: "Change password",
  reset: "Reset password",
} as const;

const ACTIONS = {
  set: "Set password",
  change: "Update password",
  reset: "Reset password",
} as const;

export default function PasswordModal({
  hasPassword,
  email,
  onClose,
  onSaved,
}: PasswordModalProps) {
  const form = usePasswordForm(hasPassword, () => {
    onSaved();
    onClose();
  });
  const { mode, draft, errors } = form;
  const usesCode = mode !== "change";

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void form.submit();
  };

  const field = (
    name: PasswordField,
    label: string,
    autoComplete: string,
    extra?: { inputMode?: "numeric"; maxLength?: number },
  ) => (
    <div className={styles.field}>
      <label htmlFor={`password-${name}`} className={styles.label}>
        {label}
      </label>
      <input
        id={`password-${name}`}
        className={styles.input}
        type={name === "code" ? "text" : "password"}
        value={draft[name]}
        autoComplete={autoComplete}
        inputMode={extra?.inputMode}
        maxLength={extra?.maxLength}
        disabled={form.saving}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] ? `password-${name}-error` : undefined}
        onChange={(e) => form.setField(name, e.target.value)}
      />
      {errors[name] && (
        <p id={`password-${name}-error`} className={styles.error} role="alert">
          {errors[name]}
        </p>
      )}
    </div>
  );

  return (
    <Modal isOpen onClose={onClose} title={TITLES[mode]} width={440}>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        {mode === "set" && (
          <p className={styles.intro}>
            Add a password to sign in without waiting for an email code. We
            email a code first to confirm it&apos;s you.
          </p>
        )}
        {mode === "reset" && (
          <p className={styles.intro}>
            We&apos;ll email a code to confirm it&apos;s you, then you can pick
            a new password.
          </p>
        )}

        {mode === "change" && (
          <>
            {field("currentPassword", "Current password", "current-password")}
            <button
              type="button"
              className={styles.linkBtn}
              onClick={() => form.setMode("reset")}
              data-testid="password-forgot"
            >
              Forgot your current password?
            </button>
          </>
        )}

        {usesCode && (
          <div className={styles.field}>
            <label htmlFor="password-code" className={styles.label}>
              Email code
            </label>
            <div className={styles.codeRow}>
              <input
                id="password-code"
                className={styles.input}
                value={draft.code}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="6-digit code"
                disabled={form.saving}
                aria-invalid={Boolean(errors.code)}
                aria-describedby={errors.code ? "password-code-error" : "password-code-hint"}
                onChange={(e) => form.setField("code", e.target.value)}
              />
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => void form.sendCode()}
                disabled={form.sendingCode || form.cooldown > 0 || form.saving}
                data-testid="password-send-code"
              >
                {form.sendingCode && <Loader2 size={14} className={styles.spin} />}
                {form.cooldown > 0
                  ? `Resend in ${form.cooldown}s`
                  : form.codeSent
                    ? "Resend code"
                    : "Send code"}
              </button>
            </div>
            {errors.code ? (
              <p id="password-code-error" className={styles.error} role="alert">
                {errors.code}
              </p>
            ) : (
              <p id="password-code-hint" className={styles.hint}>
                {form.codeSent
                  ? `Code sent to ${email}. It expires in 10 minutes.`
                  : `We'll email a 6-digit code to ${email}.`}
              </p>
            )}
            {mode === "reset" && (
              <button
                type="button"
                className={styles.linkBtn}
                onClick={() => form.setMode("change")}
                data-testid="password-use-current"
              >
                Use my current password instead
              </button>
            )}
          </div>
        )}

        {field("newPassword", "New password", "new-password")}
        {field("confirmPassword", "Confirm new password", "new-password")}
        <p className={styles.hint}>Use 8 to 128 characters.</p>

        {form.formError && (
          <p className={styles.error} role="alert" data-testid="password-form-error">
            {form.formError}
          </p>
        )}

        <div className={styles.footer}>
          <button type="button" className={styles.secondaryBtn} onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className={styles.primaryBtn}
            disabled={form.saving}
            data-testid="password-submit"
          >
            {form.saving && <Loader2 size={14} className={styles.spin} />}
            {ACTIONS[mode]}
          </button>
        </div>
      </form>
    </Modal>
  );
}
