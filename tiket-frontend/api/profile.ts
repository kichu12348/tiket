import api from "@/lib/api";
import { API_ENDPOINTS } from "@/constants/config";
import type { AuthenticatedUserProfile } from "./auth";
import type {
  DeviceSession,
  SavePasswordPayload,
  UpdateProfilePayload,
} from "@/types/profile";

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

/** Emails a 6-digit code to the account address, to confirm a password change. */
export async function sendPasswordCode(): Promise<void> {
  await api.post(API_ENDPOINTS.AUTH.PASSWORD_CODE, {});
}

export async function savePassword(payload: SavePasswordPayload): Promise<void> {
  await api.put(API_ENDPOINTS.AUTH.PASSWORD, payload);
}

/** Removes the Google link. Email-code sign-in keeps working. */
export async function unlinkGoogle(): Promise<void> {
  await api.delete(API_ENDPOINTS.AUTH.GOOGLE);
}