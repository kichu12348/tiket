import { useEventStore } from "@/store/useEventStore";
import type { EventFees } from "@/types/event";

/** Server-owned platform and gateway fee percents for the event being edited. */
export function useEventFees(): EventFees | null {
  return useEventStore((state) => state.fees);
}
