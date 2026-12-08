export type FormDraftValue = string | string[];
export type FormDraft = Record<string, FormDraftValue>;

/** One draft per event: the registration form belongs to a single event. */
export function getFormDraftKey(eventId: string): string {
  return `tiket:registration-form:${eventId}`;
}

function getStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function isDraftValue(value: unknown): value is FormDraftValue {
  return (
    typeof value === "string" ||
    (Array.isArray(value) && value.every((item) => typeof item === "string"))
  );
}

function isEmpty(value: FormDraftValue): boolean {
  return Array.isArray(value) ? value.length === 0 : value.trim() === "";
}

/**
 * Reads the saved answers as `{ [fieldId]: answer }`. Only the given field ids
 * are returned, so answers for deleted questions are ignored.
 */
export function readFormDraft(
  eventId: string,
  allowedFieldIds: readonly string[],
): FormDraft {
  const storage = getStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(getFormDraftKey(eventId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const allowed = new Set(allowedFieldIds);
    const draft: FormDraft = {};
    for (const [fieldId, value] of Object.entries(parsed)) {
      if (allowed.has(fieldId) && isDraftValue(value) && !isEmpty(value)) {
        draft[fieldId] = value;
      }
    }
    return draft;
  } catch {
    return {};
  }
}

/** Saves the non-empty answers as stringified JSON, or removes the draft. */
export function writeFormDraft(
  eventId: string,
  values: Record<string, unknown>,
): void {
  const storage = getStorage();
  if (!storage) return;
  const draft: FormDraft = {};
  for (const [fieldId, value] of Object.entries(values)) {
    if (isDraftValue(value) && !isEmpty(value)) draft[fieldId] = value;
  }
  try {
    if (Object.keys(draft).length === 0) {
      storage.removeItem(getFormDraftKey(eventId));
    } else {
      storage.setItem(getFormDraftKey(eventId), JSON.stringify(draft));
    }
  } catch {
    // Storage is full or blocked; the draft is a convenience only.
  }
}

export function clearFormDraft(eventId: string): void {
  try {
    getStorage()?.removeItem(getFormDraftKey(eventId));
  } catch {
    // Nothing to clear when storage is blocked.
  }
}
