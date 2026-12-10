import type { IconType } from "react-icons";
import {
  FiGlobe,
  FiInstagram,
  FiLinkedin,
  FiMessageCircle,
  FiTwitter,
  FiYoutube,
} from "react-icons/fi";
import type { SocialPlatform } from "@/lib/validators/event";

export interface SocialPlatformInfo {
  key: SocialPlatform;
  label: string;
  placeholder: string;
  Icon: IconType;
}

/** Order here is the order on the page: handle platforms first, then URL ones. */
export const SOCIAL_PLATFORM_INFO: readonly SocialPlatformInfo[] = [
  {
    key: "instagram",
    label: "Instagram",
    placeholder: "username",
    Icon: FiInstagram,
  },
  {
    key: "twitter",
    label: "X / Twitter",
    placeholder: "username",
    Icon: FiTwitter,
  },
  { key: "youtube", label: "YouTube", placeholder: "channel", Icon: FiYoutube },
  {
    key: "linkedin",
    label: "LinkedIn",
    placeholder: "handle",
    Icon: FiLinkedin,
  },
  {
    key: "website",
    label: "Website",
    placeholder: "Your website",
    Icon: FiGlobe,
  },
  {
    key: "community",
    label: "Community",
    placeholder: "Community link",
    Icon: FiMessageCircle,
  },
];
