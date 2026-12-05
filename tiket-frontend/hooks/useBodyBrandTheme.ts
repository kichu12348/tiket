import { useEffect } from "react";
import { generateBrandTheme } from "@/lib/color";

/**
 * Applies the --brand-* variables derived from `color` to `document.body`,
 * overriding values inherited from `:root`. Does nothing when `color` is
 * null, and removes the variables on change or unmount. Also sets
 * `data-brand` on the body so components can style for branded pages.
 */
export function useBodyBrandTheme(color: string | null): void {
  useEffect(() => {
    if (!color) return;
    const body = document.body;
    const vars = generateBrandTheme(color);
    for (const [key, value] of Object.entries(vars)) {
      body.style.setProperty(key, value);
    }
    body.dataset.brand = "true";
    return () => {
      for (const key of Object.keys(vars)) {
        body.style.removeProperty(key);
      }
      delete body.dataset.brand;
    };
  }, [color]);
}
