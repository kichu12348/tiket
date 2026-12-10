import type { ProfileSocialLinks } from "@/types/profile";
import { normalizeSocialUrl, type SocialPlatform } from "@/lib/validators/event";

export const SOCIAL_PLATFORMS: readonly SocialPlatform[] = [
  "website",
  "instagram",
  "twitter",
  "linkedin",
  "youtube",
  "community",
];

interface HandleRule {
  /** Shown next to the input, e.g. "instagram.com/". */
  prefix: string;
  /** Joined with a typed handle to build the saved URL. */
  base: string;
  /** Pulls the handle back out of a saved URL. */
  pattern: RegExp;
}

/** Platforms where the user types only a handle, like Lu.ma. Others take a full URL. */
export const HANDLE_RULES: Partial<Record<SocialPlatform, HandleRule>> = {
  instagram: {
    prefix: "instagram.com/",
    base: "https://instagram.com/",
    pattern: /^https?:\/\/(?:www\.)?instagram\.com\/@?([A-Za-z0-9._-]+)\/?$/i,
  },
  twitter: {
    prefix: "x.com/",
    base: "https://x.com/",
    pattern: /^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/@?([A-Za-z0-9_]+)\/?$/i,
  },
  youtube: {
    prefix: "youtube.com/@",
    base: "https://youtube.com/@",
    pattern: /^https?:\/\/(?:www\.)?youtube\.com\/@([A-Za-z0-9._-]+)\/?$/i,
  },
  linkedin: {
    prefix: "linkedin.com/in/",
    base: "https://linkedin.com/in/",
    pattern: /^https?:\/\/(?:www\.)?linkedin\.com\/in\/([A-Za-z0-9._%-]+)\/?$/i,
  },
};

const HANDLE = /^[A-Za-z0-9._%-]{1,100}$/;
const looksLikeUrl = (value: string) =>
  /^https?:\/\//i.test(value) || value.includes("/");

/** The handle for a saved URL, or the URL itself when it isn't a plain profile link. */
export function socialHandleFromUrl(
  platform: SocialPlatform,
  url?: string | null,
): string {
  if (!url) return "";
  const rule = HANDLE_RULES[platform];
  if (!rule) return url;
  return rule.pattern.exec(url.trim())?.[1] ?? url;
}

/** Canonical https URL for what the user typed, or null when it isn't valid. */
export function normalizeProfileSocialUrl(
  platform: SocialPlatform,
  raw?: string | null,
): string | null {
  const value = raw?.trim();
  if (!value) return null;
  const rule = HANDLE_RULES[platform];
  if (rule && !looksLikeUrl(value)) {
    const handle = value.replace(/^@/, "");
    return HANDLE.test(handle) ? `${rule.base}${handle}` : null;
  }
  return normalizeSocialUrl(platform, value);
}

export function validateProfileSocialUrl(
  platform: SocialPlatform,
  raw?: string | null,
): string | null {
  if (!raw?.trim()) return null;
  return normalizeProfileSocialUrl(platform, raw)
    ? null
    : `Invalid ${platform} URL or handle.`;
}

/** Saved links turned into what the inputs show (handles where possible). */
export function socialLinksToInputs(
  links?: ProfileSocialLinks | null,
): ProfileSocialLinks {
  const inputs: ProfileSocialLinks = {};
  for (const platform of SOCIAL_PLATFORMS) {
    const url = links?.[platform];
    if (url) inputs[platform] = socialHandleFromUrl(platform, url);
  }
  return inputs;
}

/** Input values turned into canonical URLs. Empty and invalid entries are dropped. */
export function normalizeProfileSocialLinks(
  inputs?: ProfileSocialLinks | null,
): ProfileSocialLinks {
  const links: ProfileSocialLinks = {};
  for (const platform of SOCIAL_PLATFORMS) {
    const url = normalizeProfileSocialUrl(platform, inputs?.[platform]);
    if (url) links[platform] = url;
  }
  return links;
}
