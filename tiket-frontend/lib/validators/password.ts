export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * set: no password yet, confirm with an emailed code.
 * change: has a password, confirm with the current one.
 * reset: forgot it, confirm with an emailed code.
 */
export type PasswordMode = "set" | "change" | "reset";

export interface PasswordDraft {
  currentPassword: string;
  code: string;
  newPassword: string;
  confirmPassword: string;
}

export type PasswordField = keyof PasswordDraft;
export type PasswordErrors = Partial<Record<PasswordField, string>>;

export const emptyPasswordDraft: PasswordDraft = {
  currentPassword: "",
  code: "",
  newPassword: "",
  confirmPassword: "",
};

export const validatePasswordDraft = (
  mode: PasswordMode,
  draft: PasswordDraft,
): PasswordErrors => {
  const errors: PasswordErrors = {};

  if (mode === "change") {
    if (!draft.currentPassword) {
      errors.currentPassword = "Enter your current password.";
    }
  } else if (!/^\d{6}$/.test(draft.code.trim())) {
    errors.code = "Enter the 6-digit code from your email.";
  }

  if (draft.newPassword.length < PASSWORD_MIN_LENGTH) {
    errors.newPassword = `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  } else if (draft.newPassword.length > PASSWORD_MAX_LENGTH) {
    errors.newPassword = `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`;
  }

  if (draft.confirmPassword !== draft.newPassword) {
    errors.confirmPassword = "Passwords don't match.";
  }
  return errors;
};

export const hasPasswordErrors = (errors: PasswordErrors): boolean =>
  Object.keys(errors).length > 0;
