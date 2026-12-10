import type { HeadMeta } from "@/app/[eventSlug]/functions/buildEventHead";
import type { PublicProfile } from "@/types/profile";

const SITE_NAME = "Tiket";
const MAX_DESCRIPTION = 160;

function describe(profile: PublicProfile): string {
  const bio = profile.description?.replace(/\s+/g, " ").trim();
  if (!bio) return `${profile.name} on ${SITE_NAME}.`;
  return bio.length > MAX_DESCRIPTION
    ? `${bio.slice(0, MAX_DESCRIPTION - 1).trimEnd()}…`
    : bio;
}

export function buildProfileHead(profile: PublicProfile): { meta: HeadMeta[] } {
  const title = `${profile.name} | ${SITE_NAME}`;
  const description = describe(profile);
  const meta: HeadMeta[] = [
    { title },
    { name: "description", content: description },
    { property: "og:type", content: "profile" },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
  if (profile.avatarUrl) {
    meta.push(
      { property: "og:image", content: profile.avatarUrl },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:image", content: profile.avatarUrl },
    );
  } else {
    meta.push({ name: "twitter:card", content: "summary" });
  }
  return { meta };
}
