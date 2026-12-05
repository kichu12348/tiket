import { useCallback, useRef, useState } from "react";
import {
  fetchOperationsAttendees,
  scanTicketCode,
  toggleManualCheckIn,
} from "@/api/operations";
import { getErrorMessage } from "@/lib/errors";
import { toast } from "sonner";
import type { ScanResultItem } from "../types";
import { playAudioFeedback } from "../functions/audio";
import {
  DUPLICATE_SCAN_WINDOW_MS,
  MAX_RECENT_SCANS,
  buildErrorResult,
  buildSuccessResult,
  normalizeCode,
} from "../functions/scanResult";

export interface TicketScanner {
  lastResult: ScanResultItem | null;
  recentScans: ScanResultItem[];
  isSubmitting: boolean;
  isUndoing: boolean;
  /** Returns true when the ticket was checked in. */
  submitCode: (rawCode: string) => Promise<boolean>;
  undo: (ticketId: string) => Promise<void>;
}

export function useTicketScanner(eventId: string): TicketScanner {
  const [lastResult, setLastResult] = useState<ScanResultItem | null>(null);
  const [recentScans, setRecentScans] = useState<ScanResultItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);

  const inFlightRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);

  const patchResult = useCallback(
    (id: string, patch: Partial<ScanResultItem>) => {
      setLastResult((prev) => (prev?.id === id ? { ...prev, ...patch } : prev));
      setRecentScans((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      );
    },
    [],
  );

  // Best effort: the scan response has no guest details, so look them up.
  // Staff without guest-list access simply keep seeing the ticket code.
  const attachAttendee = useCallback(
    async (item: ScanResultItem) => {
      try {
        const { attendees } = await fetchOperationsAttendees(eventId, {
          search: item.code,
          limit: 1,
        });
        const attendee = attendees.find(
          (candidate) => normalizeCode(candidate.qrCode) === item.code,
        );
        if (!attendee) return;
        patchResult(item.id, {
          attendeeName: attendee.user?.name,
          attendeeEmail: attendee.user?.email,
          ticketTier: attendee.ticketName,
        });
      } catch {
        // Keep the plain result.
      }
    },
    [eventId, patchResult],
  );

  const submitCode = useCallback(
    async (rawCode: string): Promise<boolean> => {
      const code = normalizeCode(rawCode);
      if (!code || !eventId || inFlightRef.current) return false;

      const now = Date.now();
      const previous = lastScanRef.current;
      if (
        previous &&
        previous.code === code &&
        now - previous.at < DUPLICATE_SCAN_WINDOW_MS
      ) {
        return false;
      }
      lastScanRef.current = { code, at: now };

      inFlightRef.current = true;
      setIsSubmitting(true);
      try {
        const payload = await scanTicketCode(eventId, code);
        const item = buildSuccessResult(code, payload);
        playAudioFeedback("success");
        setLastResult(item);
        setRecentScans((prev) => [item, ...prev].slice(0, MAX_RECENT_SCANS));
        void attachAttendee(item);
        return true;
      } catch (err: unknown) {
        const item = buildErrorResult(code, err);
        playAudioFeedback("error");
        setLastResult(item);
        setRecentScans((prev) => [item, ...prev].slice(0, MAX_RECENT_SCANS));
        return false;
      } finally {
        inFlightRef.current = false;
        setIsSubmitting(false);
      }
    },
    [eventId, attachAttendee],
  );

  const undo = useCallback(
    async (ticketId: string) => {
      if (!ticketId || isUndoing) return;
      setIsUndoing(true);
      try {
        await toggleManualCheckIn(eventId, ticketId, true);
        // Allow the same ticket to be scanned again right away.
        lastScanRef.current = null;
        setLastResult((prev) =>
          prev?.ticketId === ticketId
            ? { ...prev, undone: true, message: "Check-in undone." }
            : prev,
        );
        setRecentScans((prev) =>
          prev.map((item) =>
            item.ticketId === ticketId ? { ...item, undone: true } : item,
          ),
        );
      } catch (err: unknown) {
        toast.error(getErrorMessage(err) || "Could not undo the check-in.");
      } finally {
        setIsUndoing(false);
      }
    },
    [eventId, isUndoing],
  );

  return { lastResult, recentScans, isSubmitting, isUndoing, submitCode, undo };
}
