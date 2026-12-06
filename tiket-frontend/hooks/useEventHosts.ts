import { useEffect, useState } from "react";
import { getEventHosts, type EventHost } from "@/api/events";

export function useEventHosts(eventId: string) {
  const [hosts, setHosts] = useState<EventHost[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getEventHosts(eventId)
      .then((data) => {
        if (!cancelled) setHosts(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setHosts([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  return { hosts, isLoading };
}