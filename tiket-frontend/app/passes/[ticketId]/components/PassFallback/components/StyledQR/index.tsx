import React, { useId, useMemo } from "react";
import { buildQrGeometry } from "./functions/buildQrGeometry";
import styles from "./StyledQR.module.css";

interface StyledQRProps {
  value: string;
  label?: string;
}

/**
 * Rounded-dot QR code. The ink is a very dark gradient on white so phone
 * scanners and the venue check-in scanner still read it.
 */
export function StyledQR({ value, label = "Entry QR code" }: StyledQRProps) {
  const gradientId = `qr-ink-${useId().replace(/:/g, "")}`;
  const geometry = useMemo(() => buildQrGeometry(value), [value]);
  const ink = `url(#${gradientId})`;
  const { logo } = geometry;
  const logoScale = logo.size / 24;

  return (
    <svg
      className={styles.qr}
      viewBox={geometry.viewBox}
      role="img"
      aria-label={label}
      data-testid="styled-qr"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#09090d" />
          <stop offset="100%" stopColor="#2a2150" />
        </linearGradient>
      </defs>

      <path d={geometry.dots} fill={ink} />
      <path d={geometry.rings} fill={ink} fillRule="evenodd" />
      <path d={geometry.eyes} fill={ink} />

      <g transform={`translate(${logo.x} ${logo.y}) scale(${logoScale})`}>
        <rect width="24" height="24" rx="7" fill={ink} />
        <path
          d="M12 4 L13.9 10.1 L20 12 L13.9 13.9 L12 20 L10.1 13.9 L4 12 L10.1 10.1 Z"
          fill="#ffffff"
        />
      </g>
    </svg>
  );
}
