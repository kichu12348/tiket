import styles from "./CardSkeleton.module.css";

/** The card's header strip, a two-line notice and the action button, as grey blocks. */
export default function CardSkeleton() {
  return (
    <>
      <div className={`${styles.block} ${styles.header}`} />
      <div className={styles.body}>
        <div className={styles.lines}>
          <div className={`${styles.block} ${styles.lineShort}`} />
          <div className={`${styles.block} ${styles.lineLong}`} />
        </div>
        <div className={`${styles.block} ${styles.button}`} />
      </div>
    </>
  );
}
