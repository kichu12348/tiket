import { useRef } from "react";
import { Textarea } from "@/components/ui/textarea";
import { useAutosizeTextarea } from "@/hooks/useAutosizeTextarea";
import { MAX_BIO_LENGTH } from "@/lib/validators/profile";
import type { ProfileErrors } from "@/lib/validators/profile";
import styles from "./ProfileFields.module.css";

interface ProfileFieldsProps {
  name: string;
  username: string;
  bio: string;
  errors: ProfileErrors;
  disabled: boolean;
  onChange: (field: "name" | "username" | "bio", value: string) => void;
}

export default function ProfileFields({
  name,
  username,
  bio,
  errors,
  disabled,
  onChange,
}: ProfileFieldsProps) {
  const bioRef = useRef<HTMLTextAreaElement>(null);
  useAutosizeTextarea(bioRef, bio);
  const bioLength = bio.trim().length;

  return (
    <div className={styles.fields}>
      <div className={styles.field}>
        <label htmlFor="settings-name" className={styles.label}>
          Name
        </label>
        <input
          id="settings-name"
          className={styles.input}
          value={name}
          disabled={disabled}
          autoComplete="name"
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "settings-name-error" : undefined}
          onChange={(e) => onChange("name", e.target.value)}
        />
        {errors.name && (
          <p id="settings-name-error" className={styles.error} role="alert">
            {errors.name}
          </p>
        )}
      </div>

      <div className={styles.field}>
        <label htmlFor="settings-username" className={styles.label}>
          Username
        </label>
        <div
          className={`${styles.addonRow} ${errors.username ? styles.invalid : ""}`}
        >
          <span className={styles.addon} aria-hidden="true">
            @
          </span>
          <input
            id="settings-username"
            className={styles.bare}
            value={username}
            disabled={disabled}
            autoCapitalize="none"
            autoComplete="username"
            spellCheck={false}
            aria-invalid={Boolean(errors.username)}
            aria-describedby={
              errors.username
                ? "settings-username-error"
                : "settings-username-hint"
            }
            onChange={(e) => onChange("username", e.target.value)}
          />
        </div>
        {errors.username ? (
          <p id="settings-username-error" className={styles.error} role="alert">
            {errors.username}
          </p>
        ) : (
          <p id="settings-username-hint" className={styles.hint}>
            Your profile lives at /usr/{username.trim() || "username"}. Changing
            it breaks the old link.
          </p>
        )}
      </div>

      <div className={styles.field}>
        <label htmlFor="settings-bio" className={styles.label}>
          Bio
        </label>
        <Textarea
          id="settings-bio"
          ref={bioRef}
          className={styles.textarea}
          value={bio}
          rows={1}
          placeholder="Share a little about your background and interests."
          disabled={disabled}
          aria-invalid={Boolean(errors.bio)}
          aria-describedby={errors.bio ? "settings-bio-error" : undefined}
          onChange={(e) => onChange("bio", e.target.value)}
        />
        <div className={styles.bioFooter}>
          {errors.bio ? (
            <p id="settings-bio-error" className={styles.error} role="alert">
              {errors.bio}
            </p>
          ) : (
            <span />
          )}
          <span
            className={
              bioLength > MAX_BIO_LENGTH ? styles.countOver : styles.count
            }
          >
            {bioLength}/{MAX_BIO_LENGTH}
          </span>
        </div>
      </div>
    </div>
  );
}
