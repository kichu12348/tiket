import { useCallback, useEffect, useState } from "react";
import { getEventRegistration } from "@/api/tickets";
import { getErrorMessage, getErrorStatus } from "@/lib/errors";
import type { EventRegistration } from "@/types/registration";

interface RegistrationState {
  key: string;
  data: EventRegistration | null;
  error: string | null;
  statusCode: number | undefined;
}

/**
 * Loads the signed-in user's registration for one event. Makes no request
 * while signed out. `statusCode` 404 means "not registered".
 */
export function useEventRegistration(
  eventId: string | undefined,
  isSignedIn: boolean,
) {
  const [result, setResult] = useState<RegistrationState | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const enabled = Boolean(eventId) && isSignedIn;
  const key = `${eventId}:${refreshTrigger}`;

  const refetch = useCallback(() => {
    setResult(null);
    setRefreshTrigger((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !eventId) return;
    let ignore = false;

    async function load(id: string) {
      try {
        const data = await getEventRegistration(id);
        if (!ignore) setResult({ key, data, error: null, statusCode: undefined });
      } catch (err: unknown) {
        if (ignore) return;
        const statusCode = getErrorStatus(err);
        setResult({
          key,
          data: null,
          error:
            getErrorMessage(err) ||
            (statusCode === 404
              ? "You are not registered for this event."
              : "Failed to load your registration."),
          statusCode,
        });
      }
    }

    void load(eventId);
    return () => {
      ignore = true;
    };
  }, [enabled, eventId, key]);

  const current = result && result.key === key ? result : null;
  return {
    data: current?.data ?? null,
    isLoading: enabled && current === null,
    error: enabled ? (current?.error ?? null) : null,
    statusCode: enabled ? current?.statusCode : undefined,
    refetch,
  };
}
