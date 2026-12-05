import QRCode from "react-qr-code";
import { Check, Copy } from "lucide-react";
import { getShareTargets } from "../../functions/share";
import styles from "./ShareCard.module.css";

interface ShareCardProps {
  title: string;
  link: string;
  coverImage: string | null;
  copied: boolean;
  onCopy: () => void;
}

export default function ShareCard({
  title,
  link,
  coverImage,
  copied,
  onCopy,
}: ShareCardProps) {
  const targets = getShareTargets(title, link);

  return (
    <section className={styles.card} aria-label="Share event">
      <h2 className={styles.title}>Share</h2>

      <div className={styles.body}>
        <div className={styles.preview} aria-hidden="true">
          {coverImage ? (
            <img src={coverImage} alt="" className={styles.cover} />
          ) : (
            <div className={styles.coverFallback} />
          )}
        </div>

        <div className={styles.main}>
          <div className={styles.linkRow}>
            <input
              className={styles.linkInput}
              value={link}
              readOnly
              aria-label="Event link"
              onFocus={(e) => e.currentTarget.select()}
            />
            <button type="button" className={styles.copyBtn} onClick={onCopy}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              <span>{copied ? "Copied" : "Copy link"}</span>
            </button>
          </div>

          <div className={styles.targets}>
            {targets.map((target) => (
              <a
                key={target.id}
                href={target.href}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.target}
              >
                {target.label}
              </a>
            ))}
          </div>
        </div>

        <div className={styles.qr} data-testid="event-qr">
          <QRCode
            value={link}
            size={112}
            bgColor="transparent"
            fgColor="currentColor"
          />
        </div>
      </div>
    </section>
  );
}
