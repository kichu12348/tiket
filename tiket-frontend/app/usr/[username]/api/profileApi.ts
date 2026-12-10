import { API_ENDPOINTS, API_URL } from "@/constants/config";
import type { PublicProfile } from "@/types/profile";

/** Server-side fetch of a public profile. Returns null when it doesn't exist. */
export async function getPublicProfile(
  username: string,
): Promise<PublicProfile | null> {
  try {
    const res = await fetch(`${API_URL}${API_ENDPOINTS.USERS.PROFILE(username)}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: PublicProfile };
    return data.user ?? null;
  } catch {
    return null;
  }
}
