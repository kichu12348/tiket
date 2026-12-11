import { getRouteApi } from "@tanstack/react-router";
import Navbar from "@/components/Navbar";
import EventSection from "./components/EventSection";
import ProfileHeader from "./components/ProfileHeader";
import styles from "./ProfilePage.module.css";

const routeApi = getRouteApi("/usr/$username");

/** Past events shown before "View all". */
const PAST_PREVIEW = 5;

export default function PublicProfilePage() {
  const { profile, viewer } = routeApi.useLoaderData();
  const hasEvents =
    profile.upcomingEvents.length > 0 || profile.pastEvents.length > 0;

  return (
    <div className={styles.pageWrapper}>
      <div className={styles.background} />
      <div className={styles.content}>
        <Navbar
          isAuthenticated={Boolean(viewer)}
          user={
            viewer
              ? {
                  name: viewer.name,
                  avatarUrl: viewer.avatarUrl,
                  slug: viewer.slug,
                }
              : null
          }
        />
        <main className={styles.page}>
          <ProfileHeader profile={profile} />

          <div className={styles.divider} />

          {hasEvents ? (
            <>
              <EventSection
                title="Hosting"
                testId="profile-upcoming"
                events={profile.upcomingEvents}
                hostName={profile.name}
                hostAvatarUrl={profile.avatarUrl}
                emptyText="No upcoming events."
              />
              {profile.pastEvents.length > 0 && (
                <>
                  <div className={styles.divider} />
                  <EventSection
                    title="Past Events"
                    testId="profile-past"
                    events={profile.pastEvents}
                    hostName={profile.name}
                    hostAvatarUrl={profile.avatarUrl}
                    initialCount={PAST_PREVIEW}
                  />
                </>
              )}
            </>
          ) : (
            <p className={styles.empty} data-testid="profile-no-events">
              {profile.name} hasn&apos;t hosted any events yet.
            </p>
          )}
        </main>
      </div>
    </div>
  );
}
