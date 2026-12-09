import React from "react";
import styles from "./CoverGlow.module.css";

interface CoverGlowProps {
  src: string;
}

/**
 * A blurred copy of the cover image that softly lights the page behind it.
 * Place it inside a `position: relative` wrapper that is sized like the image
 * and does not clip its overflow.
 */
export default function CoverGlow({ src }: CoverGlowProps) {
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      className={styles.glow}
      data-testid="cover-glow"
    />
  );
}
