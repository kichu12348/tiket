import { useCallback } from "react";
import { toast } from "sonner";
import { unlinkGoogle } from "@/api/profile";
import { confirm } from "@/components/ConfirmModal";
import { getErrorMessage } from "@/lib/errors";

/** Asks first, then removes the Google link. Resolves true when it was removed. */
export function useUnlinkGoogle(onUnlinked: () => void) {
  return useCallback(async (): Promise<boolean> => {
    const confirmed = await confirm(
      "You can still sign in with an email code. Signing in with Google again will link it again.",
      {
        title: "Unlink Google?",
        confirmText: "Unlink",
        danger: true,
        onConfirm: async () => {
          try {
            await unlinkGoogle();
          } catch (error) {
            toast.error(getErrorMessage(error) || "Could not unlink Google.");
            // Rethrow so the dialog stays open instead of reporting success.
            throw error;
          }
        },
      },
    );
    if (!confirmed) return false;
    onUnlinked();
    toast.success("Google unlinked");
    return true;
  }, [onUnlinked]);
}
