import { useCallback, useEffect, useRef, useState } from "react";
import { createQrFrameDecoder } from "../functions/qrDecoder";

export interface CameraScanner {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isActive: boolean;
  error: string | null;
  start: () => Promise<void>;
  stop: () => void;
}

/**
 * Opens the rear camera and reports every QR code it sees. Starts on mount and
 * releases the camera on unmount. Repeated sightings of the same code are the
 * caller's concern (see useTicketScanner).
 */
export function useCameraScanner(
  onDetect: (code: string) => void,
): CameraScanner {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const onDetectRef = useRef(onDetect);
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onDetectRef.current = onDetect;
  }, [onDetect]);

  const stop = useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setIsActive(false);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setError("This browser can't open the camera. Enter the code instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setIsActive(true);
    } catch (err: unknown) {
      const denied =
        err instanceof DOMException && err.name === "NotAllowedError";
      setError(
        denied
          ? "Camera access was blocked. Allow it in your browser settings."
          : "Couldn't open the camera.",
      );
      setIsActive(false);
    }
  }, []);

  useEffect(() => {
    void start();
    return stop;
  }, [start, stop]);

  useEffect(() => {
    if (!isActive) return;
    const decoder = createQrFrameDecoder();
    let running = true;

    const tick = async () => {
      if (!running) return;
      const video = videoRef.current;
      if (video && video.readyState >= 2) {
        try {
          const code = await decoder.decodeFrame(video);
          if (code) onDetectRef.current(code);
        } catch {
          // A bad frame is not worth surfacing.
        }
      }
      if (running) frameRef.current = requestAnimationFrame(tick);
    };

    frameRef.current = requestAnimationFrame(tick);
    return () => {
      running = false;
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      decoder.reset();
    };
  }, [isActive]);

  return { videoRef, isActive, error, start, stop };
}
