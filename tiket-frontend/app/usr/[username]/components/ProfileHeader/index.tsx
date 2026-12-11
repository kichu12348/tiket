import { CalendarDays } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { SOCIAL_PLATFORM_INFO } from "@/constants/socialPlatforms";
import type { PublicProfile } from "@/types/profile";
import { formatJoined } from "../../functions/formatEventTime";
import { safeHttpUrl } from "../../functions/safeHttpUrl";
import styles from "./ProfileHeader.module.css";

interface ProfileHeaderProps {
  profile: PublicProfile;
}

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || ":)";

export default function ProfileHeader({ profile }: ProfileHeaderProps) {
  const joined = formatJoined(profile.joinedAt);
  const links = SOCIAL_PLATFORM_INFO.flatMap((platform) => {
    const href = safeHttpUrl(profile.socialLinks[platform.key]);
    return href ? [{ ...platform, href }] : [];
  });

  return (
    <header className={styles.header} data-testid="public-profile">
      <Avatar className={styles.avatar}>
        {profile.avatarUrl && (
          <AvatarImage
            src={profile.avatarUrl}
            alt={profile.name}
            referrerPolicy="no-referrer"
          />
        )}
        <AvatarFallback className={styles.fallback}>
          {initialsOf(profile.name)}
        </AvatarFallback>
      </Avatar>

      <div className={styles.info}>
        <h1 className={styles.name}>{profile.name}</h1>
        <p className={styles.handle}>@{profile.slug}</p>

        {joined && (
          <p className={styles.joined} data-testid="public-profile-joined">
            <CalendarDays size={14} aria-hidden="true" />
            Joined {joined}
          </p>
        )}

        <p className={styles.stats} data-testid="public-profile-hosted">
          <strong>{profile.hostedCount}</strong> Hosted
        </p>

        {links.length > 0 && (
          <ul className={styles.links} aria-label="Social links">
            {links.map(({ key, label, href, Icon }) => (
              <li key={key}>
                <a
                  href={href}
                  className={styles.linkBtn}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  title={label}
                  data-testid={`public-profile-link-${key}`}
                >
                  <Icon size={16} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      {profile.description && (
        <p className={styles.bio} data-testid="public-profile-bio">
          {profile.description}
        </p>
      )}
    </header>
  );
}
