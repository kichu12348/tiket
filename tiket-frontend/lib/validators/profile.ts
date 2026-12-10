import { reserved } from "@/constants/reserved";
import type { ProfileSocialLinks } from "@/types/profile";
import { SOCIAL_PLATFORMS, validateProfileSocialUrl } from "@/lib/socialLinks";
import type { SocialPlatform } from "./event";

export const MAX_AVATAR_BYTES = 1024 * 1024;
export const AVATAR_TYPES: readonly string[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
];
export const MAX_NAME_LENGTH = 255;
export const MAX_BIO_LENGTH = 500;
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_-]{2,29}$/;

export interface ProfileDraft {
  name: string;
  username: string;
  bio: string;
  socialLinks: ProfileSocialLinks;
}

export type ProfileField = "name" | "username" | "bio" | SocialPlatform;
export type ProfileErrors = Partial<Record<ProfileField, string>>;

/** Lowercases, trims and drops a leading "@" the user may type. */
export const normalizeUsername = (raw: string): string =>
  raw.trim().toLowerCase().replace(/^@/, "");

export const validateUsername = (raw: string): string | null => {
  const username = normalizeUsername(raw);
  if (!USERNAME_PATTERN.test(username)) {
    return "Use 3-30 letters, numbers, _ or -, starting with a letter or number.";
  }
  if (reserved.has(username)) return "That username is not available.";
  return null;
};

export const validateAvatarFile = (
  file: Pick<File, "type" | "size">,
): string | null => {
  if (!AVATAR_TYPES.includes(file.type)) {
    return "Use a JPEG, PNG or WebP image.";
  }
  if (file.size > MAX_AVATAR_BYTES) return "Photo must be 1 MB or smaller.";
  if (file.size === 0) return "That file is empty.";
  return null;
};

export const validateProfileDraft = (draft: ProfileDraft): ProfileErrors => {
  const errors: ProfileErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = "Name is required.";
  else if (name.length > MAX_NAME_LENGTH) errors.name = "Name is too long.";

  const usernameError = validateUsername(draft.username);
  if (usernameError) errors.username = usernameError;

  if (draft.bio.trim().length > MAX_BIO_LENGTH) {
    errors.bio = `Bio must be ${MAX_BIO_LENGTH} characters or fewer.`;
  }

  for (const platform of SOCIAL_PLATFORMS) {
    const error = validateProfileSocialUrl(platform, draft.socialLinks[platform]);
    if (error) errors[platform] = error;
  }
  return errors;
};

export const hasProfileErrors = (errors: ProfileErrors): boolean =>
  Object.keys(errors).length > 0;
