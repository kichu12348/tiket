import { useCallback, useRef } from "react";
import type { RefObject } from "react";
import { toast } from "sonner";
import { downloadQrPng } from "../functions/qr";

/** Attach `qrRef` to the element wrapping the QR svg, then call `download`. */
export function useDownloadQr(fileName: string): {
  qrRef: RefObject<HTMLDivElement | null>;
  download: () => Promise<void>;
} {
  const qrRef = useRef<HTMLDivElement | null>(null);

  const download = useCallback(async () => {
    const svg = qrRef.current?.querySelector("svg");
    if (!svg) {
      toast.error("Couldn't download the QR code.");
      return;
    }
    try {
      await downloadQrPng(svg, fileName);
    } catch {
      toast.error("Couldn't download the QR code.");
    }
  }, [fileName]);

  return { qrRef, download };
}
