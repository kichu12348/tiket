import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

const RESET_AFTER_MS = 2000;

/** Copies text and reports `copied` for a moment so a button can show "Copied". */
export function useCopyToClipboard(successMessage = "Copied"): {
  copied: boolean;
  copy: (text: string) => Promise<void>;
} {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const copy = useCallback(
    async (text: string) => {
      try {
        if (typeof navigator === "undefined" || !navigator.clipboard) {
          throw new Error("Clipboard unavailable");
        }
        await navigator.clipboard.writeText(text);
        setCopied(true);
        toast.success(successMessage);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setCopied(false), RESET_AFTER_MS);
      } catch {
        toast.error("Couldn't copy the link.");
      }
    },
    [successMessage],
  );

  return { copied, copy };
}
