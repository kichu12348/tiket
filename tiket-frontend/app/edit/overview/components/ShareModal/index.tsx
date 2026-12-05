import type { ReactNode, RefObject } from "react";
import QRCode from "react-qr-code";
import { Check, Copy, Download, Mail } from "lucide-react";
import { FaLinkedinIn, FaWhatsapp, FaXTwitter } from "react-icons/fa6";
import Modal from "@/components/Modal";
import { getShareTargets } from "../../functions/share";
import type { ShareTarget } from "../../functions/share";
import styles from "./ShareModal.module.css";

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  link: string;
  coverImage: string | null;
  copied: boolean;
  onCopy: () => void;
  qrRef: RefObject<HTMLDivElement | null>;
  onDownloadQr: () => void;
}

const TARGET_ICONS: Record<ShareTarget["id"], ReactNode> = {
  whatsapp: <FaWhatsapp size={20} />,
  x: <FaXTwitter size={18} />,
  linkedin: <FaLinkedinIn size={18} />,
  email: <Mail size={19} />,
};

export default function ShareModal({
  isOpen,
  onClose,
  title,
  subtitle,
  link,
  coverImage,
  copied,
  onCopy,
  qrRef,
  onDownloadQr,
}: ShareModalProps) {
  if (!isOpen) return null;

  const targets = getShareTargets(title, link);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Share Event"
      width={460}
      className={styles.shell}
      headerClassName={styles.header}
      withoutPadding
    >
      <div className={`${styles.body} scrollbar`}>
        <div className={styles.event}>
          <div className={styles.thumb} aria-hidden="true">
            {coverImage ? (
              <img src={coverImage} alt="" className={styles.cover} />
            ) : (
              <div className={styles.coverFallback} />
            )}
          </div>
          <div className={styles.eventText}>
            <span className={styles.eventTitle}>
              {title || "Untitled Event"}
            </span>
            <span className={styles.eventMeta}>{subtitle}</span>
          </div>
        </div>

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
              <span className={styles.targetIcon} aria-hidden="true">
                {TARGET_ICONS[target.id]}
              </span>
              <span className={styles.targetLabel}>{target.label}</span>
            </a>
          ))}
        </div>

        <div className={styles.qrBlock}>
          <div className={styles.qr} data-testid="event-qr" ref={qrRef}>
            <QRCode
              value={link}
              size={132}
              bgColor="transparent"
              fgColor="currentColor"
            />
          </div>
          <p className={styles.qrHint}>Scan to open the event on a phone</p>
          <button type="button" className={styles.downloadBtn} onClick={onDownloadQr}>
            <Download size={15} />
            <span>Download QR</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
