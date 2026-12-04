import { useCallback, useEffect, useRef, useState } from "react";
import { getFormFields } from "@/api/forms";
import { getErrorMessage } from "@/lib/errors";
import type { FormField } from "@/types/form";

/**
 * Lazily loads the registration form fields the first time `enabled` becomes
 * true. A successful load is cached for the lifetime of the hook; a failed load
 * can be repeated with `retry`.
 */
export function useEventFormFields(eventId: string, enabled: boolean) {
  const [fields, setFields] = useState<FormField[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const inFlightRef = useRef(false);
  const loadedRef = useRef(false);

  const load = useCallback(async () => {
    if (!eventId || inFlightRef.current || loadedRef.current) return;
    inFlightRef.current = true;
    setIsLoading(true);
    setError("");
    try {
      const result = await getFormFields(eventId);
      loadedRef.current = true;
      setFields(result);
      setIsLoaded(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  return { fields, isLoaded, isLoading, error, retry: load };
}
