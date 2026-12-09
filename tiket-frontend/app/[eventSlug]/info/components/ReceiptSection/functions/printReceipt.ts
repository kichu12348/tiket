export const PRINT_TARGET_ATTRIBUTE = "data-print-target";

/**
 * Prints one receipt. The print stylesheet shows only the element carrying
 * `data-print-target`, so the flag is set for the print and cleared after.
 */
export function printReceipt(element: HTMLElement | null): void {
  if (!element) return;
  const clear = () => element.removeAttribute(PRINT_TARGET_ATTRIBUTE);
  element.setAttribute(PRINT_TARGET_ATTRIBUTE, "true");
  window.addEventListener("afterprint", clear, { once: true });
  window.print();
}
