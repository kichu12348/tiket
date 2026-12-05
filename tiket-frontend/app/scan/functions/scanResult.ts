import type { ScanResultPayload } from "@/types/operations";
import type { ScanResultItem } from "../types";

/** Same code scanned again within this window is ignored (camera frames repeat). */
export const DUPLICATE_SCAN_WINDOW_MS = 3000;

export const MAX_RECENT_SCANS = 10;

let idCounter = 0;

export function createScanId(): string {
  idCounter += 1;
  return `scan-${Date.now()}-${idCounter}`;
}

export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

interface ApiErrorShape {
  response?: { data?: { error?: string; message?: string } };
  message?: string;
}

export function getScanErrorMessage(err: unknown): string {
  if (err && typeof err === "object") {
    const apiError = err as ApiErrorShape;
    return (
      apiError.response?.data?.error ||
      apiError.response?.data?.message ||
      apiError.message ||
      "This ticket could not be checked in."
    );
  }
  return "This ticket could not be checked in.";
}

export function buildSuccessResult(
  code: string,
  payload: ScanResultPayload,
): ScanResultItem {
  return {
    id: createScanId(),
    ticketId: payload.ticket?.id ?? payload.checkIn?.ticketId,
    code,
    status: "success",
    message: payload.message || "Checked in.",
    todayCheckInCount: payload.todayCheckInCount,
    totalCheckIns: payload.totalCheckIns,
    scannedAt: new Date().toISOString(),
  };
}

export function buildErrorResult(code: string, err: unknown): ScanResultItem {
  return {
    id: createScanId(),
    code,
    status: "error",
    message: getScanErrorMessage(err),
    scannedAt: new Date().toISOString(),
  };
}

export function formatScanTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Display name for a scan row: the guest if known, otherwise the raw code. */
export function getScanTitle(result: ScanResultItem): string {
  return result.attendeeName || result.code;
}
