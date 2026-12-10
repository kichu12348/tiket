import { useRef } from "react";
import { ArrowUp, Loader2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AVATAR_TYPES } from "@/lib/validators/profile";
import styles from "./AvatarField.module.css";

interface AvatarFieldProps {
  name: string;
  avatarUrl: string | null;
  /** Local preview of the file being uploaded; wins over `avatarUrl`. */
  preview: string | null;
  busy: boolean;
  error: string | null;
  onPick: (file: File) => void;
  onRemove: () => void;
}

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || ":)";

export default function AvatarField({
  name,
  avatarUrl,
  preview,
  busy,
  error,
  onPick,
  onRemove,
}: AvatarFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const shown = preview ?? avatarUrl;

  return (
    <div className={styles.field}>
      <span className={styles.label}>Profile picture</span>
      <div className={styles.avatarWrap}>
        <button
          type="button"
          className={styles.avatarBtn}
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          aria-label={avatarUrl ? "Change photo" : "Upload photo"}
          data-testid="settings-avatar-change"
        >
          <Avatar className={styles.avatar}>
            {shown && (
              <AvatarImage
                src={shown}
                alt={name || "Profile photo"}
                referrerPolicy="no-referrer"
                data-testid="settings-avatar-image"
              />
            )}
            <AvatarFallback className={styles.fallback}>
              {initialsOf(name)}
            </AvatarFallback>
          </Avatar>
        </button>
        <span className={styles.badge} aria-hidden="true">
          {busy ? (
            <Loader2 size={14} className={styles.spin} />
          ) : (
            <ArrowUp size={14} />
          )}
        </span>
        {busy && (
          <span className={styles.srOnly} role="status">
            Uploading
          </span>
        )}
      </div>
      {avatarUrl && (
        <button
          type="button"
          className={styles.removeBtn}
          onClick={onRemove}
          disabled={busy}
          data-testid="settings-avatar-remove"
        >
          Remove photo
        </button>
      )}
      <p
        className={error ? styles.error : styles.hint}
        role={error ? "alert" : undefined}
      >
        {error ?? "JPEG, PNG or WebP, up to 1 MB."}
      </p>
      <input
        ref={inputRef}
        type="file"
        accept={AVATAR_TYPES.join(",")}
        className={styles.fileInput}
        data-testid="settings-avatar-input"
        aria-label="Choose a profile photo"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onPick(file);
        }}
      />
    </div>
  );
}
