import { useEffect, useState } from "react";
import { getMe } from "@/api/auth";
import type { AuthenticatedUserProfile } from "@/api/auth";

export interface NavbarUser {
  name: string;
  avatarUrl?: string | null;
  slug?: string;
}

function toNavbarUser(profile: AuthenticatedUserProfile): NavbarUser {
  return {
    name: profile.name,
    avatarUrl: profile.avatarUrl,
    slug: profile.slug,
  };
}

/** Loads the signed-in user's display info for the Navbar avatar. */
export function useCurrentUser(enabled = true): NavbarUser | null {
  const [user, setUser] = useState<NavbarUser | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let ignore = false;
    void getMe().then((profile) => {
      if (!ignore && profile) setUser(toNavbarUser(profile));
    });
    return () => {
      ignore = true;
    };
  }, [enabled]);

  return enabled ? user : null;
}
