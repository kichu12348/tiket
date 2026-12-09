import QRCode from "qrcode";

/** Empty modules around the code, inside the SVG. */
const QUIET_ZONE = 2;
const FINDER_SIZE = 7;
/**
 * Data modules are soft rounded squares that fill most of their cell. Fully
 * round dots look nicer but fail to decode on codes larger than version 3.
 */
const DOT_SIZE = 0.92;
const DOT_INSET = (1 - DOT_SIZE) / 2;

export interface QrGeometry {
  viewBox: string;
  /** Rounded squares for the data modules. */
  dots: string;
  /** Outer ring of the three corner markers (fill with evenodd). */
  rings: string;
  /** Solid centre of the three corner markers. */
  eyes: string;
  /** Square cleared in the middle for the logo. */
  logo: { x: number; y: number; size: number };
}

function roundedRect(
  x: number,
  y: number,
  size: number,
  radius: number,
): string {
  const r = Math.min(radius, size / 2);
  const end = x + size;
  const bottom = y + size;
  return [
    `M${x + r} ${y}`,
    `H${end - r}`,
    `A${r} ${r} 0 0 1 ${end} ${y + r}`,
    `V${bottom - r}`,
    `A${r} ${r} 0 0 1 ${end - r} ${bottom}`,
    `H${x + r}`,
    `A${r} ${r} 0 0 1 ${x} ${bottom - r}`,
    `V${y + r}`,
    `A${r} ${r} 0 0 1 ${x + r} ${y}`,
    "Z",
  ].join("");
}

/**
 * Turns a string into SVG path data for a rounded-module QR code with soft corner
 * markers and a cleared centre. Error correction is level H so the cleared
 * centre and rounded dots still scan.
 */
export function buildQrGeometry(value: string): QrGeometry {
  const qr = QRCode.create(value, { errorCorrectionLevel: "H" });
  const count = qr.modules.size;

  const logoSize = Math.max(5, 2 * Math.round(count * 0.1) + 1);
  const logoStart = Math.floor((count - logoSize) / 2);
  const logoEnd = logoStart + logoSize;

  const finderOrigins = [
    { row: 0, col: 0 },
    { row: 0, col: count - FINDER_SIZE },
    { row: count - FINDER_SIZE, col: 0 },
  ];

  const isFinder = (row: number, col: number) =>
    finderOrigins.some(
      (o) =>
        row >= o.row &&
        row < o.row + FINDER_SIZE &&
        col >= o.col &&
        col < o.col + FINDER_SIZE,
    );

  const isLogo = (row: number, col: number) =>
    row >= logoStart && row < logoEnd && col >= logoStart && col < logoEnd;

  let dots = "";
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.modules.get(row, col) !== 1) continue;
      if (isFinder(row, col) || isLogo(row, col)) continue;
      dots += roundedRect(col + DOT_INSET, row + DOT_INSET, DOT_SIZE, 0.3);
    }
  }

  let rings = "";
  let eyes = "";
  for (const { row, col } of finderOrigins) {
    rings += roundedRect(col, row, 7, 2.4);
    rings += roundedRect(col + 1, row + 1, 5, 1.5);
    eyes += roundedRect(col + 2, row + 2, 3, 1);
  }

  const total = count + QUIET_ZONE * 2;

  return {
    viewBox: `${-QUIET_ZONE} ${-QUIET_ZONE} ${total} ${total}`,
    dots,
    rings,
    eyes,
    logo: { x: logoStart + 1, y: logoStart + 1, size: logoSize - 2 },
  };
}
