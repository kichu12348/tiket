const SVG_NS = "http://www.w3.org/2000/svg";
const EXPORT_SIZE = 1024;
const QUIET_ZONE = 64;

/**
 * The on-screen code draws in `currentColor` so it follows the white tile.
 * A standalone image has no parent to inherit from, so pin it to black.
 */
export function prepareQrSvg(markup: string): string {
  const pinned = markup.replaceAll("currentColor", "#000000");
  return pinned.includes("xmlns=")
    ? pinned
    : pinned.replace("<svg", `<svg xmlns="${SVG_NS}"`);
}

export function qrFileName(slug: string): string {
  const safe = slug.replace(/[^a-z0-9-_]/gi, "") || "event";
  return `${safe}-qr.png`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not render the QR code"));
    image.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not create the QR image"));
    }, "image/png");
  });
}

/** Renders the on-screen QR svg as a black-on-white PNG and saves it. */
export async function downloadQrPng(
  svg: SVGSVGElement,
  fileName: string,
): Promise<void> {
  const markup = prepareQrSvg(new XMLSerializer().serializeToString(svg));
  const image = await loadImage(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`,
  );

  const canvas = document.createElement("canvas");
  canvas.width = EXPORT_SIZE + QUIET_ZONE * 2;
  canvas.height = EXPORT_SIZE + QUIET_ZONE * 2;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, QUIET_ZONE, QUIET_ZONE, EXPORT_SIZE, EXPORT_SIZE);

  const url = URL.createObjectURL(await canvasToBlob(canvas));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
