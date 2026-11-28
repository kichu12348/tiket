import React from "react";
import QRCode from "react-qr-code";
import { Lock } from "lucide-react";
import { getImageUrl } from "@/constants/config";
import type { TicketPassData } from "@/types/ticket";
import { interpolatePassToken } from "../../utils/interpolatePassToken";
import styles from "./CustomTicketCanvas.module.css";

export interface CustomTicketCanvasProps {
  pass: TicketPassData;
  containerRef?: React.RefObject<HTMLDivElement | null>;
}

const DEFAULT_CANVAS_WIDTH = 2082;
const DEFAULT_CANVAS_HEIGHT = 576;

function formatLockedStatusLabel(status: TicketPassData["status"]): string {
  if (status === "pending_approval") return "PENDING APPROVAL";
  return status.toUpperCase().replace(/_/g, " ");
}

export function CustomTicketCanvas({
  pass,
  containerRef: externalContainerRef,
}: CustomTicketCanvasProps) {
  const localContainerRef = React.useRef<HTMLDivElement>(null);
  const containerRef = externalContainerRef || localContainerRef;

  const templateConfig = pass.ticketType?.templateConfig ?? null;
  const canvasWidth = templateConfig?.canvasWidth || DEFAULT_CANVAS_WIDTH;
  const canvasHeight = templateConfig?.canvasHeight || DEFAULT_CANVAS_HEIGHT;
  const layers = templateConfig?.layers ?? [];
  const rawBgUrl = pass.ticketType?.templateImageUrl || null;
  const backgroundImageUrl = rawBgUrl ? getImageUrl(rawBgUrl) : null;

  const [containerWidth, setContainerWidth] =
    React.useState<number>(canvasWidth);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const width = el.getBoundingClientRect().width;
      if (width > 0) {
        setContainerWidth(width);
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const width = entry.contentRect.width;
          if (width > 0) {
            setContainerWidth(width);
          }
        }
      });
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, [canvasWidth, containerRef]);

  const scale = canvasWidth > 0 ? containerWidth / canvasWidth : 1;
  const containerHeight = canvasHeight * scale;
  const isScannable = pass.status === "active" || pass.status === "used";

  return (
    <div
      ref={containerRef}
      className={styles.canvasContainer}
      style={{
        width: "100%",
        height: `${containerHeight}px`,
      }}
      data-testid="custom-ticket-container"
    >
      <div
        className={styles.canvasArtboard}
        style={{
          width: `${canvasWidth}px`,
          height: `${canvasHeight}px`,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
        data-testid="custom-ticket-artboard"
      >
        {backgroundImageUrl && (
          <img
            src={backgroundImageUrl}
            alt="Ticket Background"
            className={styles.canvasBackground}
            data-testid="custom-ticket-bg"
          />
        )}

        {layers.map((layer) => {
          const isQr = layer.type === "qr";
          const rotation = layer.rotation ?? 0;
          const layerWidth =
            layer.width || (isQr ? layer.fontSize || 300 : 320);
          const layerHeight =
            layer.height || (isQr ? layer.fontSize || 300 : 80);

          const baseStyle: React.CSSProperties = {
            position: "absolute",
            left: `${layer.x}px`,
            top: `${layer.y}px`,
            width: `${layerWidth}px`,
            height: `${layerHeight}px`,
            transform: `rotate(${rotation}deg)`,
            transformOrigin: "center center",
          };

          if (isQr) {
            if (isScannable) {
              const qrBg = layer.qrBgColor || "#ffffff";
              const qrFg = layer.qrColor || layer.fontColor || "#000000";

              return (
                <div
                  key={layer.id}
                  className={styles.elementWrapper}
                  style={baseStyle}
                  data-testid="qr-container"
                >
                  <div
                    className={styles.qrContainer}
                    style={{
                      backgroundColor: qrBg,
                    }}
                  >
                    <QRCode
                      value={pass.qrCode}
                      size={Math.max(
                        16,
                        Math.min(layerWidth, layerHeight) - 24,
                      )}
                      fgColor={qrFg}
                      bgColor={qrBg}
                      className={styles.qrSvg}
                    />
                  </div>
                </div>
              );
            }

            return (
              <div
                key={layer.id}
                className={styles.elementWrapper}
                style={baseStyle}
                data-testid="locked-qr-badge"
              >
                <div className={styles.lockedQrBadge}>
                  <Lock size={16} className={styles.lockedQrIcon} />
                  <span className={styles.lockedQrText}>
                    {formatLockedStatusLabel(pass.status)}
                  </span>
                  <span className={styles.lockedQrSubtext}>QR Unscannable</span>
                </div>
              </div>
            );
          }

          const renderedText = interpolatePassToken(
            layer.tokenOrText || "",
            pass,
          );

          return (
            <div
              key={layer.id}
              className={styles.elementWrapper}
              style={{
                ...baseStyle,
                color: layer.fontColor || "#ffffff",
                fontFamily: layer.fontFamily || "'Inter', sans-serif",
                fontWeight: layer.fontWeight || 600,
                fontStyle: layer.fontStyle || "normal",
                textDecoration: layer.textDecoration || "none",
                fontSize: `${layer.fontSize}px`,
                letterSpacing: `${layer.lineSpacing ?? 0}px`,
                alignItems: "flex-start",
                wordBreak: "break-word",
                lineHeight: 1.2,
              }}
              data-testid={`custom-element-${layer.id}`}
            >
              <div
                style={{
                  display: "-webkit-box",
                  WebkitBoxOrient: "vertical",
                  WebkitLineClamp: layer.maxLines || 1,
                  overflow: "hidden",
                  width: "100%",
                  textAlign: "left",
                }}
              >
                {renderedText}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default CustomTicketCanvas;
