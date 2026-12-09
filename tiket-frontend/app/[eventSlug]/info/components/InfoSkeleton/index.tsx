import styles from "./InfoSkeleton.module.css";

export default function InfoSkeleton() {
  return (
    <div
      className={styles.skeleton}
      role="status"
      aria-busy="true"
      aria-label="Loading your registration"
      data-testid="info-skeleton"
    >
      <div className={styles.banner} />
      <div className={styles.card} />
      <div className={styles.card} />
    </div>
  );
}
