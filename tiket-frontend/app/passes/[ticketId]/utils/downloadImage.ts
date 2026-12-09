import { toPng } from "html-to-image";
import QRCode from "qrcode";
import { getImageUrl } from "@/constants/config";
import type { TicketPassData } from "@/types/ticket";
import { interpolatePassToken } from "./interpolatePassToken";

const DEFAULT_CANVAS_WIDTH = 2082;
const DEFAULT_CANVAS_HEIGHT = 576;

function loadHtmlImage(
  src: string,
  crossOrigin?: string,
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (crossOrigin) {
      img.crossOrigin = crossOrigin;
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  if (!text) return [];
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }

    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (
        maxWidth > 0 &&
        ctx.measureText(candidate).width > maxWidth &&
        current
      ) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
      if (lines.length >= maxLines) break;
    }

    if (lines.length < maxLines && current) {
      lines.push(current);
    }
    if (lines.length >= maxLines) break;
  }

  return lines.slice(0, maxLines);
}

function drawTextDecoration(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  fontSize: number,
  decoration: string,
  color: string,
) {
  if (decoration !== "underline" && decoration !== "line-through") return;
  const lineY =
    decoration === "underline" ? y + fontSize * 1.05 : y + fontSize * 0.55;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, fontSize * 0.06);
  ctx.beginPath();
  ctx.moveTo(x, lineY);
  ctx.lineTo(x + width, lineY);
  ctx.stroke();
  ctx.restore();
}

export async function exportCustomTicketToCanvas(
  pass: TicketPassData,
): Promise<string | undefined> {
  if (typeof window === "undefined") return undefined;

  const config = pass.ticketType?.templateConfig ?? null;
  const canvasWidth = config?.canvasWidth || DEFAULT_CANVAS_WIDTH;
  const canvasHeight = config?.canvasHeight || DEFAULT_CANVAS_HEIGHT;
  const layers = config?.layers ?? [];

  const canvas = document.createElement("canvas");
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;

  const rawBgUrl = pass.ticketType?.templateImageUrl || null;
  const bgUrl = rawBgUrl ? getImageUrl(rawBgUrl) : null;

  if (bgUrl) {
    const bgImg = await loadHtmlImage(bgUrl, "anonymous");
    if (bgImg && bgImg.naturalWidth > 0) {
      ctx.drawImage(bgImg, 0, 0, canvasWidth, canvasHeight);
    } else {
      ctx.fillStyle = "#1c1c1e";
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    }
  } else {
    ctx.fillStyle = "#1c1c1e";
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  }

  const isScannable = pass.status === "active" || pass.status === "used";

  for (const layer of layers) {
    const isQr = layer.type === "qr";
    const layerWidth = layer.width || (isQr ? layer.fontSize || 300 : 320);
    const layerHeight = layer.height || (isQr ? layer.fontSize || 300 : 80);
    const rotation = layer.rotation ?? 0;
    const cx = layer.x + layerWidth / 2;
    const cy = layer.y + layerHeight / 2;

    ctx.save();
    if (rotation !== 0) {
      ctx.translate(cx, cy);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.translate(-cx, -cy);
    }

    if (isQr) {
      const qrBg = layer.qrBgColor || "#ffffff";
      const qrFg = layer.qrColor || layer.fontColor || "#000000";

      if (isScannable && pass.qrCode) {
        const qrSize = Math.max(16, Math.min(layerWidth, layerHeight) - 24);
        const qrX = layer.x + (layerWidth - qrSize) / 2;
        const qrY = layer.y + (layerHeight - qrSize) / 2;

        ctx.fillStyle = qrBg;
        ctx.fillRect(layer.x, layer.y, layerWidth, layerHeight);

        try {
          const qrDataUrl = await QRCode.toDataURL(pass.qrCode, {
            errorCorrectionLevel: "M",
            margin: 0,
            width: Math.round(qrSize),
            color: {
              dark: qrFg,
              light: qrBg,
            },
          });
          const qrImg = await loadHtmlImage(qrDataUrl);
          if (qrImg && qrImg.naturalWidth > 0) {
            ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
          }
        } catch {
          // Leave QR background rect intact on failure
        }
      } else {
        ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
        ctx.fillRect(layer.x, layer.y, layerWidth, layerHeight);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
        ctx.lineWidth = 2;
        ctx.strokeRect(layer.x, layer.y, layerWidth, layerHeight);

        const badgeLabel =
          pass.status === "pending_approval"
            ? "PENDING APPROVAL"
            : pass.status.toUpperCase().replace(/_/g, " ");
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 18px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeLabel, cx, cy);
      }
    } else {
      const text = interpolatePassToken(layer.tokenOrText || "", pass);
      if (text) {
        const fontSize = layer.fontSize || 24;
        const fontFamily = layer.fontFamily || "'Inter', sans-serif";
        const fontWeight = layer.fontWeight || 600;
        const fontStyle = layer.fontStyle || "normal";
        const fontColor = layer.fontColor || "#ffffff";
        const maxLines = Math.max(1, layer.maxLines || 1);
        const lineHeightPx = fontSize * 1.2;

        ctx.beginPath();
        ctx.rect(layer.x, layer.y, layerWidth, layerHeight);
        ctx.clip();

        ctx.font = `${fontStyle} ${fontWeight} ${fontSize}px ${fontFamily}`;
        ctx.fillStyle = fontColor;
        ctx.textBaseline = "top";
        ctx.textAlign = "left";

        const lines = wrapTextLines(ctx, text, layerWidth, maxLines);
        lines.forEach((line, index) => {
          const lineY = layer.y + index * lineHeightPx;
          if (lineY < layer.y + layerHeight) {
            ctx.fillText(line, layer.x, lineY, layerWidth);
            if (layer.textDecoration) {
              const lineWidth = Math.min(
                layerWidth,
                ctx.measureText(line).width,
              );
              drawTextDecoration(
                ctx,
                layer.x,
                lineY,
                lineWidth,
                fontSize,
                layer.textDecoration,
                fontColor,
              );
            }
          }
        });
      }
    }

    ctx.restore();
  }

  return canvas.toDataURL("image/png");
}

export const downloadImg = async (
  node: HTMLDivElement | null,
  name: string,
  pass?: TicketPassData | null,
): Promise<string | undefined> => {
  if (typeof window === "undefined") return undefined;

  try {
    let dataUrl: string | undefined;

    const hasCustomTemplate = Boolean(
      pass?.ticketType?.templateConfig || pass?.ticketType?.templateImageUrl,
    );

    if (hasCustomTemplate && pass) {
      try {
        dataUrl = await exportCustomTicketToCanvas(pass);
      } catch (canvasErr) {
        console.warn(
          "Offscreen canvas export failed, falling back to DOM capture:",
          canvasErr,
        );
      }
    }

    if (!dataUrl && node) {
      dataUrl = await toPng(node, {
        quality: 1,
        pixelRatio: 2,
        cacheBust: true,
        // The pass card is translucent, so give the PNG a solid backdrop.
        backgroundColor: "#121316",
        style: {
          transform: "scale(1)",
        },
      });
    }

    if (!dataUrl) return undefined;

    const sanitizedName = (name || "pass")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "-")
      .replace(/-+/g, "-");
    const link = document.createElement("a");
    link.download = `${sanitizedName}-tiket.png`;
    link.href = dataUrl;
    link.click();
    return dataUrl;
  } catch (err) {
    console.error("Failed to generate ticket image:", err);
    return undefined;
  }
};

export const downloadImage = downloadImg;
