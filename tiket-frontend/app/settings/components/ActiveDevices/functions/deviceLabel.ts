import type { DeviceSession } from "@/types/profile";

/** "Chrome on Windows", or the known half, or "Unknown device". */
export function deviceLabel(device: Pick<DeviceSession, "browser" | "os">): string {
  const browser = device.browser !== "Unknown" ? device.browser : "";
  const os = device.os !== "Unknown" ? device.os : "";
  if (browser && os) return `${browser} on ${os}`;
  return browser || os || "Unknown device";
}
