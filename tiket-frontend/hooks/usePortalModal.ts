import { useCallback, useEffect, useRef } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface UsePortalModalOptions {
  isOpen: boolean;
  canClose: boolean;
  onClose: () => void;
}

/**
 * Dialog behaviour for a hand-rolled portal modal: body scroll lock, Escape to
 * close, focus into the dialog on open and back to the trigger on close, and a
 * Tab loop inside the dialog. `canClose` blocks every dismissal path.
 */
export function usePortalModal({
  isOpen,
  canClose,
  onClose,
}: UsePortalModalOptions) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const canCloseRef = useRef(canClose);
  const onCloseRef = useRef(onClose);
  canCloseRef.current = canClose;
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (canCloseRef.current) onCloseRef.current();
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [isOpen]);

  const handleDialogKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key !== "Tab" || !dialogRef.current) return;
      const items = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      );
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [],
  );

  const requestClose = useCallback(() => {
    if (canCloseRef.current) onCloseRef.current();
  }, []);

  return { dialogRef, handleDialogKeyDown, requestClose };
}
