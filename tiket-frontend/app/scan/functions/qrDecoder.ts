import jsQR from "jsqr";
import type {
  BarcodeDetectorConstructor,
  BarcodeDetectorInstance,
} from "../types";

export const getBarcodeDetector = (): BarcodeDetectorConstructor | null => {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    BarcodeDetector?: BarcodeDetectorConstructor;
  };
  return win.BarcodeDetector ?? null;
};

export interface QrFrameDecoder {
  decodeFrame: (video: HTMLVideoElement) => Promise<string | null>;
  reset: () => void;
}

/**
 * Decodes QR codes from a live video frame, preferring native BarcodeDetector
 * when supported and falling back to an offscreen canvas + jsQR on browsers
 * without native support (such as iOS Safari and Firefox).
 */
export function createQrFrameDecoder(): QrFrameDecoder {
  let detector: BarcodeDetectorInstance | null | undefined;
  let canvas: HTMLCanvasElement | null = null;

  const resolveDetector = (): BarcodeDetectorInstance | null => {
    if (detector !== undefined) return detector;
    const DetectorClass = getBarcodeDetector();
    if (!DetectorClass) {
      detector = null;
      return null;
    }
    try {
      detector = new DetectorClass({ formats: ["qr_code"] });
    } catch {
      detector = null;
    }
    return detector;
  };

  return {
    async decodeFrame(video: HTMLVideoElement): Promise<string | null> {
      if (video.readyState < 2) return null;

      const nativeDetector = resolveDetector();
      if (nativeDetector) {
        try {
          const barcodes = await nativeDetector.detect(video);
          return barcodes[0]?.rawValue ?? null;
        } catch {
          return null;
        }
      }

      if (typeof document === "undefined") return null;

      const width = video.videoWidth;
      const height = video.videoHeight;
      if (!width || !height) return null;

      if (!canvas) {
        canvas = document.createElement("canvas");
      }
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;

      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;

      ctx.drawImage(video, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);
      const result = jsQR(imageData.data, width, height, {
        inversionAttempts: "dontInvert",
      });
      return result?.data ?? null;
    },

    reset(): void {
      detector = undefined;
      canvas = null;
    },
  };
}
