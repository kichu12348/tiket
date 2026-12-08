import { useCallback, useEffect, useRef } from "react";
import type { FieldValues, UseFormWatch } from "react-hook-form";
import { clearFormDraft, writeFormDraft } from "@/lib/formDraft";

export const FORM_DRAFT_DEBOUNCE_MS = 500;

/**
 * Saves the form's answers to local storage shortly after the visitor stops
 * typing. Turn `enabled` on only once the form holds its restored values, so
 * the empty initial state never overwrites a saved draft.
 */
export function useFormDraft(
  eventId: string,
  watch: UseFormWatch<FieldValues>,
  enabled: boolean,
) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRef = useRef<Record<string, unknown> | null>(null);
  const cancelPending = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    latestRef.current = null;
  }, []);
  useEffect(() => {
    if (!enabled || !eventId) return;
    const flush = () => {
      const values = latestRef.current;
      cancelPending();
      if (values) writeFormDraft(eventId, values);
    };
    const subscription = watch((values) => {
      latestRef.current = values;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flush, FORM_DRAFT_DEBOUNCE_MS);
    });
    return () => {
      subscription.unsubscribe();
      // Closing the modal inside the debounce window must not lose answers.
      flush();
    };
  }, [enabled, eventId, watch, cancelPending]);
  const clearDraft = useCallback(() => {
    cancelPending();
    clearFormDraft(eventId);
  }, [cancelPending, eventId]);
  return { clearDraft };
}
