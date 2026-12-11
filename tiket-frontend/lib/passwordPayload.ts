import type { SavePasswordPayload } from "@/types/profile";
import type { PasswordDraft, PasswordMode } from "@/lib/validators/password";

/** What the API needs for this mode: the current password, or the emailed code. */
export const buildPasswordPayload = (
  mode: PasswordMode,
  draft: PasswordDraft,
): SavePasswordPayload =>
  mode === "change"
    ? {
        newPassword: draft.newPassword,
        currentPassword: draft.currentPassword,
      }
    : { newPassword: draft.newPassword, code: draft.code.trim() };
