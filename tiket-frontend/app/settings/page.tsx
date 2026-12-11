import type { SubmitEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, Loader2 } from "lucide-react";
import Navbar from "@/components/Navbar";
import { Skeleton } from "@/components/ui/skeleton";
import { useActiveDevices } from "@/hooks/useActiveDevices";
import { useAvatarUpload } from "@/hooks/useAvatarUpload";
import { useProfileSettings } from "@/hooks/useProfileSettings";
import { useToken } from "@/hooks/useToken";
import { useUnlinkGoogle } from "@/hooks/useUnlinkGoogle";
import ActiveDevices from "./components/ActiveDevices";
import AvatarField from "./components/AvatarField";
import ConnectedAccounts from "./components/ConnectedAccounts";
import PasswordCard from "./components/PasswordCard";
import ProfileFields from "./components/ProfileFields";
import SocialLinksFields from "./components/SocialLinksFields";
import styles from "./Settings.module.css";

export default function SettingsPage() {
  const { logout } = useToken();
  const settings = useProfileSettings();
  const avatar = useAvatarUpload(settings.saveAvatar);
  const devices = useActiveDevices();
  const unlinkGoogle = useUnlinkGoogle(() =>
    settings.applyAccountChange({ googleLinked: false }),
  );
  const { profile, draft, errors, saving } = settings;

  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    void settings.save();
  };

  return (
    <div className={styles.pageWrapper}>
      <div className={styles.background} />
      <div className={styles.content}>
        <Navbar
          isAuthenticated
          borderBottom
          onSignOut={logout}
          user={
            profile
              ? {
                  name: profile.name,
                  avatarUrl: profile.avatarUrl,
                  slug: profile.slug,
                }
              : null
          }
        />
        <main className={styles.page}>
          <header className={styles.header}>
            <Link
              to="/home"
              className={styles.iconBtn}
              aria-label="Back to home"
              data-testid="settings-back"
            >
              <ChevronLeft size={18} />
            </Link>
            <div>
              <h1 className={styles.title}>Settings</h1>
            </div>
          </header>

          {settings.loading && (
            <div className={styles.card} data-testid="settings-loading">
              <Skeleton className={styles.skeletonField} />
              <Skeleton className={styles.skeletonField} />
              <Skeleton className={styles.skeletonArea} />
            </div>
          )}

          {!settings.loading && !profile && (
            <div
              className={styles.card}
              role="alert"
              data-testid="settings-error"
            >
              <p className={styles.sectionTitle}>
                We couldn&apos;t load your profile
              </p>
              <p className={styles.hint}>
                Check your connection, or{" "}
                <Link to="/signin" className={styles.link}>
                  sign in again
                </Link>
                .
              </p>
            </div>
          )}

          {profile && (
            <>
              <form className={styles.card} onSubmit={onSubmit} noValidate>
                <h2 className={styles.sectionTitle}>Your profile</h2>
                <div className={styles.profileGrid}>
                  <ProfileFields
                    name={draft.name}
                    username={draft.username}
                    bio={draft.bio}
                    errors={errors}
                    disabled={saving}
                    onChange={settings.setField}
                  />
                  <div className={styles.avatarCol}>
                    <AvatarField
                      name={draft.name}
                      avatarUrl={profile.avatarUrl ?? null}
                      preview={avatar.preview}
                      busy={avatar.busy}
                      error={avatar.error}
                      onPick={(file) => void avatar.upload(file)}
                      onRemove={() => void avatar.remove()}
                    />
                  </div>
                </div>

                <div className={styles.divider} />

                <div className={styles.socialBlock}>
                  <span className={styles.fieldLabel}>Social links</span>
                  <SocialLinksFields
                    links={draft.socialLinks}
                    errors={errors}
                    disabled={saving}
                    onChange={settings.setSocialLink}
                  />
                </div>

                <div className={styles.actions}>
                  {profile.slug && (
                    <Link
                      to="/usr/$username"
                      params={{ username: profile.slug }}
                      className={styles.secondaryBtn}
                      data-testid="settings-view-profile"
                    >
                      View profile
                    </Link>
                  )}
                  <button
                    type="submit"
                    className={styles.primaryBtn}
                    disabled={!settings.dirty || saving}
                    data-testid="settings-save"
                  >
                    {saving && <Loader2 size={16} className={styles.spin} />}
                    {saving ? "Saving" : "Save changes"}
                  </button>
                </div>
              </form>

              <PasswordCard
                hasPassword={Boolean(profile.hasPassword)}
                email={profile.email}
                onChanged={() => settings.applyAccountChange({ hasPassword: true })}
              />
              <ConnectedAccounts
                googleLinked={Boolean(profile.googleLinked)}
                email={profile.email}
                onUnlink={() => void unlinkGoogle()}
              />
              <ActiveDevices
                devices={devices.devices}
                loading={devices.loading}
                failed={devices.failed}
              />
            </>
          )}
        </main>
      </div>
    </div>
  );
}
