import { useEffect, useState } from "react";
import { getSessions } from "@/api/profile";
import type { DeviceSession } from "@/types/profile";

export interface UseActiveDevicesReturn {
  devices: DeviceSession[];
  loading: boolean;
  failed: boolean;
}

/** Loads the devices signed in to this account. Read only. */
export function useActiveDevices(): UseActiveDevicesReturn {
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const sessions = await getSessions();
        if (!ignore) setDevices(sessions);
      } catch {
        if (!ignore) setFailed(true);
      } finally {
        if (!ignore) setLoading(false);
      }
    })();
    return () => {
      ignore = true;
    };
  }, []);

  return { devices, loading, failed };
}
