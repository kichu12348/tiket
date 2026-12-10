import api from "@/lib/api";
import { API_ENDPOINTS } from "@/constants/config";
import type { AuthenticatedUserProfile } from "./auth";
import type { DeviceSession, UpdateProfilePayload } from "@/types/profile";

/** Partial update of the signed-in user's profile. Resolves to the saved user. */
export async function updateMe(
  payload: UpdateProfilePayload,
): Promise<AuthenticatedUserProfile> {
  const res = await api.patch<{ user: AuthenticatedUserProfile }>(
    API_ENDPOINTS.AUTH.ME,
    payload,
  );
  return res.data.user;
}

/** Devices currently signed in to this account, newest first. */
export async function getSessions(): Promise<DeviceSession[]> {
  const res = await api.get<{ sessions: DeviceSession[] }>(
    API_ENDPOINTS.AUTH.SESSIONS,
  );
  return res.data.sessions;
}
