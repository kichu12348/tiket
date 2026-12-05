import { describe, expect, test } from "bun:test";
import { computeSnap, getLayerBox } from "../components/TicketDesignStudio/utils/snapping";

describe("computeSnap", () => {
  const box = { x: 0, y: 0, width: 100, height: 50 };

  test("snaps the left edge to the artboard edge within the threshold", () => {
    const result = computeSnap({ ...box, x: 4, y: 120 }, [], 800, 400, 1);
    expect(result.x).toBe(0);
    expect(result.guides.vertical).toEqual([0]);
  });

  test("snaps the center to the artboard center", () => {
    const result = computeSnap({ ...box, x: 347, y: 120 }, [], 800, 400, 1);
    expect(result.x).toBe(350);
    expect(result.guides.vertical).toContain(400);
  });

  test("snaps to the edges of another layer on both axes", () => {
    const other = { x: 200, y: 100, width: 80, height: 40 };
    const result = computeSnap({ ...box, x: 203, y: 98 }, [other], 800, 400, 1);
    expect(result.x).toBe(200);
    expect(result.y).toBe(100);
    expect(result.guides.vertical).toContain(200);
    expect(result.guides.horizontal).toContain(100);
  });

  test("does not snap or show guides outside the threshold", () => {
    const result = computeSnap({ ...box, x: 30, y: 30 }, [], 800, 400, 1);
    expect(result.x).toBe(30);
    expect(result.y).toBe(30);
    expect(result.guides.vertical).toEqual([]);
    expect(result.guides.horizontal).toEqual([]);
  });

  test("threshold is measured in screen pixels, so it shrinks when zoomed in", () => {
    const zoomedIn = computeSnap({ ...box, x: 4, y: 30 }, [], 800, 400, 2);
    expect(zoomedIn.x).toBe(4);
    const zoomedOut = computeSnap({ ...box, x: 8, y: 30 }, [], 800, 400, 0.5);
    expect(zoomedOut.x).toBe(0);
  });
});

describe("getLayerBox", () => {
  test("falls back to size for QR layers and defaults for text layers", () => {
    expect(
      getLayerBox({ id: "q", type: "qr", x: 1, y: 2, size: 90 }),
    ).toEqual({ x: 1, y: 2, width: 90, height: 90 });
    expect(
      getLayerBox({ id: "t", type: "text", x: 5, y: 6, size: 20 }),
    ).toEqual({ x: 5, y: 6, width: 320, height: 80 });
  });
});
