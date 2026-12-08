/**
 * Guests have no login session, so the browser remembers that this visitor
 * registered for an event. It only drives the card ("Sign in to view your
 * ticket"); the server stays the source of truth.
 */
export interface RegistrationMarker {
  id: string;
  status: "completed" | "pending_approval";
  totalAmount: string;
  ticketId: string | null;
  ticketTypeName: string | null;
}

function getStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function getRegistrationMarkerKey(eventId: string): string {
  return `tiket:registered:${eventId}`;
}

export function readRegistrationMarker(
  eventId: string,
): RegistrationMarker | null {
  try {
    const raw = getStorage()?.getItem(getRegistrationMarkerKey(eventId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const marker = parsed as Partial<RegistrationMarker>;
    if (
      typeof marker.id !== "string" ||
      (marker.status !== "completed" && marker.status !== "pending_approval")
    )
      return null;
    return {
      id: marker.id,
      status: marker.status,
      totalAmount: String(marker.totalAmount ?? "0"),
      ticketId: typeof marker.ticketId === "string" ? marker.ticketId : null,
      ticketTypeName:
        typeof marker.ticketTypeName === "string" ? marker.ticketTypeName : null,
    };
  } catch {
    return null;
  }
}

export function writeRegistrationMarker(
  eventId: string,
  marker: RegistrationMarker,
): void {
  try {
    getStorage()?.setItem(
      getRegistrationMarkerKey(eventId),
      JSON.stringify(marker),
    );
  } catch {
    // The marker is a convenience; skip when storage is blocked.
  }
}
