import { Monitor, Smartphone } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { DeviceSession } from "@/types/profile";
import { deviceLabel } from "./functions/deviceLabel";
import { formatSignedIn } from "./functions/formatSignedIn";
import styles from "./ActiveDevices.module.css";

interface ActiveDevicesProps {
  devices: DeviceSession[];
  loading: boolean;
  failed: boolean;
}

export default function ActiveDevices({
  devices,
  loading,
  failed,
}: ActiveDevicesProps) {
  return (
    <section className={styles.card} aria-labelledby="settings-devices">
      <div>
        <h2 id="settings-devices" className={styles.title}>
          Active devices
        </h2>
        <p className={styles.subtitle}>
          You&apos;re currently signed in to Tiket on these devices.
        </p>
      </div>

      {loading && (
        <div className={styles.list} data-testid="settings-devices-loading">
          <Skeleton className={styles.skeleton} />
        </div>
      )}

      {!loading && failed && (
        <p className={styles.empty} role="alert">
          We couldn&apos;t load your devices.
        </p>
      )}

      {!loading && !failed && devices.length === 0 && (
        <p className={styles.empty} data-testid="settings-devices-empty">
          Your devices will show up here the next time you sign in.
        </p>
      )}

      {!loading && !failed && devices.length > 0 && (
        <ul className={styles.list}>
          {devices.map((device) => {
            const Icon = device.device === "mobile" ? Smartphone : Monitor;
            const meta = [device.location, formatSignedIn(device.createdAt)]
              .filter(Boolean)
              .join(" · ");
            return (
              <li
                key={device.id}
                className={styles.row}
                data-testid="settings-device"
              >
                <Icon size={18} className={styles.icon} aria-hidden="true" />
                <div className={styles.text}>
                  <div className={styles.nameLine}>
                    <span className={styles.name}>{deviceLabel(device)}</span>
                    {device.current && (
                      <span className={styles.chip} data-testid="settings-device-current">
                        This device
                      </span>
                    )}
                  </div>
                  {meta && <span className={styles.meta}>{meta}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
