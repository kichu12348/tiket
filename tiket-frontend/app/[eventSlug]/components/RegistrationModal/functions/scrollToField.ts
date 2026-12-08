/**
 * Smoothly scrolls the field wrapper (`data-field-id`) for `fieldId` to the
 * middle of its scrollable ancestor. Returns false when it is not in the DOM.
 */
export function scrollToField(fieldId: string): boolean {
  const target = Array.from(
    document.querySelectorAll<HTMLElement>("[data-field-id]"),
  ).find((node) => node.dataset.fieldId === fieldId);
  if (!target) return false;
  if (typeof target.scrollIntoView === "function") {
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  return true;
}
