import React from "react";
import styles from "./PassSkeleton.module.css";

/** Placeholder shaped like the template pass and its download button. */
export function PassSkeleton() {
  return (
    <div
      className={styles.skeleton}
      aria-busy="true"
      aria-label="Loading ticket pass"
      data-testid="pass-skeleton"
    >
      <div className={`${styles.template} ${styles.shimmer}`} />
      <div className={`${styles.button} ${styles.shimmer}`} />
    </div>
  );
}
