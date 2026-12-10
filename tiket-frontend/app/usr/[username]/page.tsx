import { Link, getRouteApi } from "@tanstack/react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { SOCIAL_PLATFORM_INFO } from "@/constants/socialPlatforms";
import { safeHttpUrl } from "./functions/safeHttpUrl";
import styles from "./ProfilePage.module.css";

const routeApi = getRouteApi("/usr/$username");

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || ":)";

export default function PublicProfilePage() {
  const profile = routeApi.useLoaderData();
  const links = SOCIAL_PLATFORM_INFO.flatMap((platform) => {
    const href = safeHttpUrl(profile.socialLinks[platform.key]);
    return href ? [{ ...platform, href }] : [];
  });

  return (
    <div className={styles.pageWrapper}>
      <header className={styles.header}>
        <Link to="/" className={styles.logo}>
          Tiket<span className={styles.dot}>.</span>
        </Link>
      </header>
      <main className={styles.page}>
        <section className={styles.card} data-testid="public-profile">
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
          <h1 className={styles.name}>{profile.name}</h1>
          <p className={styles.handle}>@{profile.slug}</p>
          {profile.description && (
            <p className={styles.bio} data-testid="public-profile-bio">
              {profile.description}
            </p>
          )}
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
                    <Icon size={18} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
