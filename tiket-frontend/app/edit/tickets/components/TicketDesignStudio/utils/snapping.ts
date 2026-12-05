import type { TicketDesignerLayer } from "../types";

/** Distance (in screen pixels) within which a layer edge or center snaps to a target. */
export const SNAP_THRESHOLD_PX = 6;

export interface SnapBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapGuides {
  /** Artboard x positions of vertical guide lines. */
  vertical: number[];
  /** Artboard y positions of horizontal guide lines. */
  horizontal: number[];
}

export interface SnapResult {
  x: number;
  y: number;
  guides: SnapGuides;
}

export const EMPTY_GUIDES: SnapGuides = { vertical: [], horizontal: [] };

export function getLayerBox(layer: TicketDesignerLayer): SnapBox {
  const isQr = layer.type === "qr";
  return {
    x: layer.x,
    y: layer.y,
    width: layer.width || (isQr ? layer.size : 320),
    height: layer.height || (isQr ? layer.size : 80),
  };
}

function axisPoints(start: number, size: number): number[] {
  return [start, start + size / 2, start + size];
}

function buildTargets(
  artboardSize: number,
  others: SnapBox[],
  axis: "x" | "y",
): number[] {
  const targets = axisPoints(0, artboardSize);
  for (const box of others) {
    if (axis === "x") targets.push(...axisPoints(box.x, box.width));
    else targets.push(...axisPoints(box.y, box.height));
  }
  return targets;
}

function snapAxis(
  start: number,
  size: number,
  artboardSize: number,
  targets: number[],
  threshold: number,
): { position: number; guides: number[] } {
  const points = axisPoints(start, size);
  let bestDelta = 0;
  let bestDistance = threshold + 1;
  for (const target of targets) {
    for (const point of points) {
      const distance = Math.abs(target - point);
      if (distance <= threshold && distance < bestDistance) {
        bestDistance = distance;
        bestDelta = target - point;
      }
    }
  }

  const position = Math.max(
    0,
    Math.min(artboardSize - size, Math.round(start + bestDelta)),
  );
  const snappedPoints = axisPoints(position, size);
  const guides = Array.from(
    new Set(
      targets.filter((target) =>
        snappedPoints.some((point) => Math.abs(point - target) < 1),
      ),
    ),
  );
  return { position, guides };
}

/**
 * Snaps a box being moved to the artboard edges/center and to the edges/center
 * of the other layers. `thresholdPx` is in screen pixels and is converted to
 * artboard units with `scale`.
 */
export function computeSnap(
  moving: SnapBox,
  others: SnapBox[],
  artboardW: number,
  artboardH: number,
  scale: number,
  thresholdPx: number = SNAP_THRESHOLD_PX,
): SnapResult {
  const threshold = thresholdPx / (scale > 0 ? scale : 1);
  const xResult = snapAxis(
    moving.x,
    moving.width,
    artboardW,
    buildTargets(artboardW, others, "x"),
    threshold,
  );
  const yResult = snapAxis(
    moving.y,
    moving.height,
    artboardH,
    buildTargets(artboardH, others, "y"),
    threshold,
  );
  return {
    x: xResult.position,
    y: yResult.position,
    guides: { vertical: xResult.guides, horizontal: yResult.guides },
  };
}
