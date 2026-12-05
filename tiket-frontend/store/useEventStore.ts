import { create } from "zustand";
import type { Event, EventFees } from "@/types/event";

interface EventState {
  event: Event | null;
  /** Server-owned fee rates, kept apart from `event` so PATCH responses can't clear them. */
  fees: EventFees | null;
  isLoading: boolean;
  permissions: string[];
  isOwner: boolean;
  setEvent: (event: Event) => void;
  setFees: (fees: EventFees | null) => void;
  setPermissions: (permissions: string[], isOwner?: boolean) => void;
  updateEventLocally: (partialEvent: Partial<Event>) => void;
  setIsLoading: (isLoading: boolean) => void;
}

export const useEventStore = create<EventState>((set) => ({
  event: null,
  fees: null,
  isLoading: true,
  permissions: [],
  isOwner: true,
  setEvent: (event) => set({ event, isLoading: false }),
  setFees: (fees) => set({ fees }),
  setPermissions: (permissions, isOwner = false) =>
    set({ permissions, isOwner }),
  updateEventLocally: (partialEvent) =>
    set((state) => ({
      event: state.event ? { ...state.event, ...partialEvent } : null,
    })),
  setIsLoading: (isLoading) => set({ isLoading }),
}));
