import type { SendResult } from "../types";

/** The request never reached the provider, so nothing was sent. */
const NOT_CONNECTED_CODES = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
]);

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Request failed.";
}

/**
 * Sorts a failed `fetch` into "nothing was sent" or "may have been sent". A
 * timeout or a dropped connection counts as uncertain because the provider can
 * accept the message and still fail to answer.
 */
export function classifyFetchFailure(
  error: unknown,
  signal: AbortSignal,
): SendResult {
  if (signal.aborted) {
    return { status: "uncertain", error: "The provider did not answer in time." };
  }
  const code = errorCode(error);
  if (code && NOT_CONNECTED_CODES.has(code)) {
    return { status: "provider_error", error: errorMessage(error) };
  }
  return { status: "uncertain", error: errorMessage(error) };
}
