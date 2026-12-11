import type { EventSocialLinks } from "@/types/event";

export type ProfileSocialLinks = EventSocialLinks;

/** Fields the signed-in user may change. Sent as a partial PATCH. */
/** Body for setting or changing the password. Send `currentPassword` or `code`, not both. */
export interface SavePasswordPayload {
  newPassword: string;
  currentPassword?: string;
  code?: string;
}

/** One signed-in device, as listed under "Active devices". */
export interface DeviceSession {
  id: string;
  browser: string;
  os: string;
  device: "desktop" | "mobile";
  location: string | null;
  /** ISO time of the sign-in. */
  createdAt: string;
  /** True for the device making this request. */
  current: boolean;
}

export interface UpdateProfilePayload {
  name?: string;
  description?: string | null;
  slug?: string;
  avatarUrl?: string | null;
  socialLinks?: ProfileSocialLinks;
}

/** What `/usr/$username` shows. Never contains private fields. */
export interface PublicProfile {
  name: string;
  avatarUrl: string | null;
  description: string | null;
  slug: string;
  socialLinks: ProfileSocialLinks;
}
