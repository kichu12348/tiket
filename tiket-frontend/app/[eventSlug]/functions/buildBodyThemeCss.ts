const SAFE_NAME = /^--[a-z0-9-]+$/;
const SAFE_VALUE = /^#[0-9a-f]{3,8}$/i;

/**
 * CSS that puts the brand variables, and the brand background, on `body`.
 * Only generated hex values pass the filter, so nothing user-typed can end up
 * inside the style element.
 */
export function buildBodyThemeCss(vars: Record<string, string>): string {
  const declarations = Object.entries(vars)
    .filter(([name, value]) => SAFE_NAME.test(name) && SAFE_VALUE.test(value))
    .map(([name, value]) => `${name}:${value}`);
  declarations.push(
    "background-color:var(--brand-70)",
    "background-image:none",
  );
  return `body{${declarations.join(";")}}`;
}
