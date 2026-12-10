import { SOCIAL_PLATFORM_INFO } from "@/constants/socialPlatforms";
import { HANDLE_RULES } from "@/lib/socialLinks";
import type { ProfileErrors } from "@/lib/validators/profile";
import type { ProfileSocialLinks } from "@/types/profile";
import styles from "./SocialLinksFields.module.css";

interface SocialLinksFieldsProps {
  links: ProfileSocialLinks;
  errors: ProfileErrors;
  disabled: boolean;
  onChange: (platform: keyof ProfileSocialLinks, value: string) => void;
}

export default function SocialLinksFields({
  links,
  errors,
  disabled,
  onChange,
}: SocialLinksFieldsProps) {
  return (
    <div className={styles.grid}>
      {SOCIAL_PLATFORM_INFO.map(({ key, label, placeholder, Icon }) => {
        const prefix = HANDLE_RULES[key]?.prefix;
        return (
          <div key={key} className={styles.item}>
            <div className={styles.line}>
              <Icon
                size={16}
                className={styles.icon}
                title={label}
                aria-hidden="true"
              />
              <div
                className={`${styles.control} ${errors[key] ? styles.invalid : ""}`}
              >
                {prefix && (
                  <span className={styles.prefix} aria-hidden="true">
                    {prefix}
                  </span>
                )}
                <input
                  className={styles.input}
                  aria-label={label}
                  placeholder={placeholder}
                  value={links[key] ?? ""}
                  disabled={disabled}
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={Boolean(errors[key])}
                  aria-describedby={
                    errors[key] ? `settings-${key}-error` : undefined
                  }
                  onChange={(e) => onChange(key, e.target.value)}
                />
              </div>
            </div>
            {errors[key] && (
              <p
                id={`settings-${key}-error`}
                className={styles.error}
                role="alert"
              >
                {errors[key]}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
