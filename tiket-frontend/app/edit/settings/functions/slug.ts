export const MIN_SLUG_LENGTH = 3;

/** Keeps the field to lowercase letters, digits and single hyphens while typing. */
export function sanitizeSlugInput(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

export interface PreparedSlug {
  slug: string;
  error: string | null;
}

/** Trims stray hyphens from the ends and checks the length before saving. */
export function prepareSlug(raw: string): PreparedSlug {
  const trimmed = raw.trim();
  if (!trimmed) return { slug: "", error: "Slug cannot be empty." };

  const slug = trimmed.replace(/^-+|-+$/g, "");
  if (slug.length < MIN_SLUG_LENGTH) {
    return {
      slug,
      error: `Slug must be at least ${MIN_SLUG_LENGTH} characters long.`,
    };
  }
  return { slug, error: null };
}
