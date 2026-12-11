import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { savePassword, sendPasswordCode } from "@/api/profile";
import { getErrorMessage } from "@/lib/errors";
import { buildPasswordPayload } from "@/lib/passwordPayload";
import {
  emptyPasswordDraft,
  hasPasswordErrors,
  validatePasswordDraft,
  type PasswordDraft,
  type PasswordErrors,
  type PasswordField,
  type PasswordMode,
} from "@/lib/validators/password";

/** Matches the server's wait between code requests. */
export const CODE_RESEND_SECONDS = 60;

export interface UsePasswordFormReturn {
  mode: PasswordMode;
  setMode: (mode: PasswordMode) => void;
  draft: PasswordDraft;
  setField: (field: PasswordField, value: string) => void;
  errors: PasswordErrors;
  /** An error that isn't tied to one field (network, rate limit, ...). */
  formError: string | null;
  codeSent: boolean;
  sendingCode: boolean;
  /** Seconds until another code can be requested. */
  cooldown: number;
  saving: boolean;
  sendCode: () => Promise<boolean>;
  submit: () => Promise<boolean>;
}

/** Puts a server message next to the field it is about, when it's clear which. */
const fieldForMessage = (message: string): PasswordField | null => {
  if (/current password/i.test(message)) return "currentPassword";
  if (/code/i.test(message)) return "code";
  if (/password must be/i.test(message)) return "newPassword";
  return null;
};

export function usePasswordForm(
  hasPassword: boolean,
  onSaved: () => void,
): UsePasswordFormReturn {
  const [mode, setModeState] = useState<PasswordMode>(
    hasPassword ? "change" : "set",
  );
  const [draft, setDraft] = useState<PasswordDraft>(emptyPasswordDraft);
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const setMode = useCallback((next: PasswordMode) => {
    setModeState(next);
    setErrors({});
    setFormError(null);
  }, []);

  const setField = useCallback((field: PasswordField, value: string) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    setFormError(null);
    setErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  const sendCode = useCallback(async (): Promise<boolean> => {
    if (sendingCode || cooldown > 0) return false;
    setSendingCode(true);
    setFormError(null);
    try {
      await sendPasswordCode();
      setCodeSent(true);
      setCooldown(CODE_RESEND_SECONDS);
      return true;
    } catch (error) {
      setFormError(getErrorMessage(error) || "Could not send the code. Try again.");
      return false;
    } finally {
      setSendingCode(false);
    }
  }, [sendingCode, cooldown]);

  const submit = useCallback(async (): Promise<boolean> => {
    if (submitting.current) return false;
    const found = validatePasswordDraft(mode, draft);
    setErrors(found);
    if (hasPasswordErrors(found)) return false;

    submitting.current = true;
    setSaving(true);
    setFormError(null);
    try {
      await savePassword(buildPasswordPayload(mode, draft));
      toast.success(mode === "set" ? "Password set" : "Password updated");
      onSaved();
      return true;
    } catch (error) {
      const message = getErrorMessage(error) || "Could not save your password.";
      const field = fieldForMessage(message);
      if (field) setErrors({ [field]: message });
      else setFormError(message);
      return false;
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }, [mode, draft, onSaved]);

  return {
    mode,
    setMode,
    draft,
    setField,
    errors,
    formError,
    codeSent,
    sendingCode,
    cooldown,
    saving,
    sendCode,
    submit,
  };
}
