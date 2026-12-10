import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getSignedUrl, uploadToCDN } from "@/api/events";
import { getErrorMessage } from "@/lib/errors";
import { validateAvatarFile } from "@/lib/validators/profile";

export interface UseAvatarUploadReturn {
  /** Local object URL of the file being uploaded, or null. */
  preview: string | null;
  busy: boolean;
  error: string | null;
  upload: (file: File) => Promise<boolean>;
  remove: () => Promise<boolean>;
}

/**
 * Picks, validates and uploads a profile photo, then hands the CDN URL to
 * `save`. A failed upload or save leaves the current avatar untouched.
 */
export function useAvatarUpload(
  save: (avatarUrl: string | null) => Promise<void>,
): UseAvatarUploadReturn {
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const working = useRef(false);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const fail = useCallback((message: string) => {
    setError(message);
    toast.error(message);
    return false;
  }, []);

  const upload = useCallback(
    async (file: File): Promise<boolean> => {
      if (working.current) return false;
      const invalid = validateAvatarFile(file);
      if (invalid) return fail(invalid);

      working.current = true;
      setBusy(true);
      setError(null);
      setPreview(
        typeof URL.createObjectURL === "function"
          ? URL.createObjectURL(file)
          : null,
      );
      try {
        const signed = await getSignedUrl(file.name, file.type, {
          objType: "avatar",
          size: file.size,
        });
        const cdnUrl = signed.fileUrl ?? signed.filename;
        await uploadToCDN(signed.url, file, cdnUrl);
        await save(cdnUrl);
        toast.success("Photo updated");
        return true;
      } catch (e) {
        return fail(getErrorMessage(e) || "Could not upload your photo");
      } finally {
        working.current = false;
        setBusy(false);
        setPreview(null);
      }
    },
    [save, fail],
  );

  const remove = useCallback(async (): Promise<boolean> => {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    setError(null);
    try {
      await save(null);
      toast.success("Photo removed");
      return true;
    } catch (e) {
      return fail(getErrorMessage(e) || "Could not remove your photo");
    } finally {
      working.current = false;
      setBusy(false);
    }
  }, [save, fail]);

  return { preview, busy, error, upload, remove };
}
