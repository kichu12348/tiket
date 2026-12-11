import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { TOKEN_KEY } from "@/constants/config";
import { getMe } from "@/app/[eventSlug]/api/eventApi";
import type { AuthenticatedUser } from "@/app/[eventSlug]/api/eventApi";
import type { PublicProfile } from "@/types/profile";
import { getPublicProfile } from "./profileApi";

export interface PublicProfilePageData {
  profile: PublicProfile;
  /** Whoever is looking, so the navbar can show their menu. Null when signed out. */
  viewer: AuthenticatedUser | null;
}

export const fetchPublicProfile = createServerFn({ method: "GET" })
  .validator((username: string) => username)
  .handler(
    async ({ data: username }): Promise<PublicProfilePageData | null> => {
      const token = getCookie(TOKEN_KEY);
      const [profile, viewer] = await Promise.all([
        getPublicProfile(username),
        token ? getMe(token) : Promise.resolve(null),
      ]);
      return profile ? { profile, viewer } : null;
    },
  );
