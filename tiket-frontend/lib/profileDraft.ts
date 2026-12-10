import type { AuthenticatedUserProfile } from "@/api/auth";
import type { UpdateProfilePayload } from "@/types/profile";
import {
  SOCIAL_PLATFORMS,
  normalizeProfileSocialLinks,
  socialLinksToInputs,
} from "@/lib/socialLinks";
import { normalizeUsername, type ProfileDraft } from "@/lib/validators/profile";

export const emptyProfileDraft: ProfileDraft = {
  name: "",
  username: "",
  bio: "",
  socialLinks: {},
};

export const draftFromProfile = (
  profile: AuthenticatedUserProfile,
): ProfileDraft => ({
  name: profile.name,
  username: profile.slug ?? "",
  bio: profile.description ?? "",
  socialLinks: socialLinksToInputs(profile.socialLinks),
});

/**
 * Only the fields that differ from the saved profile, normalized for the API.
 * An empty result means there is nothing to save.
 */
export const buildProfilePatch = (
  draft: ProfileDraft,
  profile: AuthenticatedUserProfile,
): UpdateProfilePayload => {
  const patch: UpdateProfilePayload = {};

  const name = draft.name.trim();
  if (name !== profile.name) patch.name = name;

  const username = normalizeUsername(draft.username);
  if (username !== (profile.slug ?? "")) patch.slug = username;

  const bio = draft.bio.trim();
  if (bio !== (profile.description ?? "")) patch.description = bio || null;

  const links = normalizeProfileSocialLinks(draft.socialLinks);
  const saved = normalizeProfileSocialLinks(profile.socialLinks);
  if (SOCIAL_PLATFORMS.some((platform) => links[platform] !== saved[platform])) {
    patch.socialLinks = links;
  }
  return patch;
};