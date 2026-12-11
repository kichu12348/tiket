import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { getMe } from "@/api/auth";
import type { AuthenticatedUserProfile } from "@/api/auth";
import { updateMe } from "@/api/profile";
import { getErrorMessage, getErrorStatus } from "@/lib/errors";
import {
  buildProfilePatch,
  draftFromProfile,
  emptyProfileDraft,
} from "@/lib/profileDraft";
import {
  hasProfileErrors,
  validateProfileDraft,
  type ProfileDraft,
  type ProfileErrors,
  type ProfileField,
} from "@/lib/validators/profile";
import type { ProfileSocialLinks } from "@/types/profile";

export interface UseProfileSettingsReturn {
  profile: AuthenticatedUserProfile | null;
  loading: boolean;
  loadFailed: boolean;
  draft: ProfileDraft;
  errors: ProfileErrors;
  dirty: boolean;
  saving: boolean;
  setField: (field: "name" | "username" | "bio", value: string) => void;
  setSocialLink: (platform: keyof ProfileSocialLinks, value: string) => void;
  save: () => Promise<boolean>;
  /** Persists the avatar on its own, without touching unsaved text edits. */
  saveAvatar: (avatarUrl: string | null) => Promise<void>;
  /** Reflects a password or Google change made elsewhere on the page. */
  applyAccountChange: (
    change: Partial<Pick<AuthenticatedUserProfile, "hasPassword" | "googleLinked">>,
  ) => void;
}

export function useProfileSettings(): UseProfileSettingsReturn {
  const [profile, setProfile] = useState<AuthenticatedUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [draft, setDraft] = useState<ProfileDraft>(emptyProfileDraft);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    let ignore = false;
    (async () => {
      const user = await getMe();
      if (ignore) return;
      if (user) {
        setProfile(user);
        setDraft(draftFromProfile(user));
      } else {
        setLoadFailed(true);
      }
      setLoading(false);
    })();
    return () => {
      ignore = true;
    };
  }, []);

  const clearError = useCallback((field: ProfileField) => {
    setErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  const setField = useCallback(
    (field: "name" | "username" | "bio", value: string) => {
      setDraft((prev) => ({ ...prev, [field]: value }));
      clearError(field);
    },
    [clearError],
  );

  const setSocialLink = useCallback(
    (platform: keyof ProfileSocialLinks, value: string) => {
      setDraft((prev) => ({
        ...prev,
        socialLinks: { ...prev.socialLinks, [platform]: value },
      }));
      clearError(platform);
    },
    [clearError],
  );

  const patch = useMemo(
    () => (profile ? buildProfilePatch(draft, profile) : {}),
    [draft, profile],
  );
  const dirty = Object.keys(patch).length > 0;

  const save = useCallback(async (): Promise<boolean> => {
    if (!profile || submitting.current) return false;
    const found = validateProfileDraft(draft);
    setErrors(found);
    if (hasProfileErrors(found)) return false;
    if (!dirty) return true;

    submitting.current = true;
    setSaving(true);
    try {
      const saved = await updateMe(patch);
      setProfile(saved);
      setDraft(draftFromProfile(saved));
      toast.success("Profile saved");
      return true;
    } catch (error) {
      const message = getErrorMessage(error);
      const status = getErrorStatus(error);
      if (status === 409 || (status === 400 && /username/i.test(message))) {
        setErrors({ username: message });
      } else {
        toast.error(message || "Could not save your profile");
      }
      return false;
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }, [profile, draft, dirty, patch]);

  const saveAvatar = useCallback(async (avatarUrl: string | null) => {
    const saved = await updateMe({ avatarUrl });
    setProfile((prev) =>
      prev ? { ...prev, avatarUrl: saved.avatarUrl ?? null } : saved,
    );
  }, []);

  const applyAccountChange = useCallback(
    (
      change: Partial<
        Pick<AuthenticatedUserProfile, "hasPassword" | "googleLinked">
      >,
    ) => {
      setProfile((prev) => (prev ? { ...prev, ...change } : prev));
    },
    [],
  );

  return {
    profile,
    loading,
    loadFailed,
    draft,
    errors,
    dirty,
    saving,
    setField,
    setSocialLink,
    save,
    saveAvatar,
    applyAccountChange,
  };
}
