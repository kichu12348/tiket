import { useCallback, useEffect, useRef, useState } from "react";
import type { TicketDesignerLayer } from "../types";
import type { StudioMode } from "../types";
import {
  EMPTY_GUIDES,
  computeSnap,
  getLayerBox,
  type SnapGuides,
} from "../utils/snapping";

export type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

interface UseLayerInteractionParams {
  artboardW: number;
  artboardH: number;
  mode: StudioMode;
  layers: TicketDesignerLayer[];
  setLayers: React.Dispatch<React.SetStateAction<TicketDesignerLayer[]>>;
  setSelectedLayerId: (id: string | null) => void;
}

export function useLayerInteraction({
  artboardW,
  artboardH,
  mode,
  layers,
  setLayers,
  setSelectedLayerId,
}: UseLayerInteractionParams) {
  const [snapGuides, setSnapGuides] = useState<SnapGuides>(EMPTY_GUIDES);
  const layersRef = useRef(layers);
  useEffect(() => {
    layersRef.current = layers;
  }, [layers]);

  // Move layer via drag
  const handleLayerMouseDown = useCallback(
    (
      e: React.MouseEvent,
      layerId: string,
      initialX: number,
      initialY: number,
      currentScale = 1,
    ) => {
      if (mode === "preview") return;
      e.stopPropagation();
      setSelectedLayerId(layerId);

      const startMouseX = e.clientX;
      const startMouseY = e.clientY;
      const effectiveScale = currentScale > 0 ? currentScale : 1;

      const onMouseMove = (moveEvent: MouseEvent) => {
        const dx = (moveEvent.clientX - startMouseX) / effectiveScale;
        const dy = (moveEvent.clientY - startMouseY) / effectiveScale;

        const current = layersRef.current.find((l) => l.id === layerId);
        if (!current) return;
        const box = getLayerBox(current);
        const rawX = Math.max(
          0,
          Math.min(artboardW - box.width, Math.round(initialX + dx)),
        );
        const rawY = Math.max(
          0,
          Math.min(artboardH - box.height, Math.round(initialY + dy)),
        );
        const others = layersRef.current
          .filter((l) => l.id !== layerId)
          .map(getLayerBox);
        const snapped = computeSnap(
          { ...box, x: rawX, y: rawY },
          others,
          artboardW,
          artboardH,
          effectiveScale,
        );

        setSnapGuides(snapped.guides);
        setLayers((prev) =>
          prev.map((l) =>
            l.id === layerId ? { ...l, x: snapped.x, y: snapped.y } : l,
          ),
        );
      };

      const onMouseUp = () => {
        setSnapGuides(EMPTY_GUIDES);
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
      };

      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [mode, artboardW, artboardH, setLayers, setSelectedLayerId],
  );

  // Resize layer via 8 Figma-style handles (horizontal & vertical independent pulling)
  const handleResizeMouseDown = useCallback(
    (
      e: React.MouseEvent,
      layer: TicketDesignerLayer,
      handle: ResizeHandle,
      currentScale = 1,
    ) => {
      if (mode === "preview") return;
      e.stopPropagation();
      e.preventDefault();
      setSelectedLayerId(layer.id);

      const startMouseX = e.clientX;
      const startMouseY = e.clientY;
      const effectiveScale = currentScale > 0 ? currentScale : 1;

      const startX = layer.x;
      const startY = layer.y;
      const isQr = layer.type === "qr";
      const startW = layer.width || (isQr ? layer.size : 320);
      const startH = layer.height || (isQr ? layer.size : 80);
      const minW = 20;
      const minH = 20;

      const onMouseMove = (moveEvent: MouseEvent) => {
        const dx = (moveEvent.clientX - startMouseX) / effectiveScale;
        const dy = (moveEvent.clientY - startMouseY) / effectiveScale;

        setLayers((prev) =>
          prev.map((l) => {
            if (l.id !== layer.id) return l;

            let newX = startX;
            let newY = startY;
            let newW = startW;
            let newH = startH;

            // Horizontal pulling: only moves the targeted horizontal side
            if (handle === "e" || handle === "se" || handle === "ne") {
              newW = Math.max(
                minW,
                Math.min(artboardW - startX, Math.round(startW + dx)),
              );
            } else if (handle === "w" || handle === "sw" || handle === "nw") {
              const rightEdge = startX + startW;
              const candidateX = Math.round(startX + dx);
              const clampedX = Math.max(
                0,
                Math.min(rightEdge - minW, candidateX),
              );
              newX = clampedX;
              newW = rightEdge - clampedX;
            }

            // Vertical pulling: only moves the targeted vertical side
            if (handle === "s" || handle === "se" || handle === "sw") {
              newH = Math.max(
                minH,
                Math.min(artboardH - startY, Math.round(startH + dy)),
              );
            } else if (handle === "n" || handle === "ne" || handle === "nw") {
              const bottomEdge = startY + startH;
              const candidateY = Math.round(startY + dy);
              const clampedY = Math.max(
                0,
                Math.min(bottomEdge - minH, candidateY),
              );
              newY = clampedY;
              newH = bottomEdge - clampedY;
            }

            if (isQr) {
              let qrSize = Math.max(minW, Math.min(newW, newH));
              if (handle === "e" || handle === "w") {
                qrSize = Math.max(minW, newW);
              } else if (handle === "s" || handle === "n") {
                qrSize = Math.max(minH, newH);
              }

              // Keep anchor side steady if top or left was pulled
              if (handle === "w" || handle === "sw" || handle === "nw") {
                newX = startX + startW - qrSize;
              }
              if (handle === "n" || handle === "ne" || handle === "nw") {
                newY = startY + startH - qrSize;
              }

              return {
                ...l,
                x: Math.max(0, newX),
                y: Math.max(0, newY),
                width: qrSize,
                height: qrSize,
                size: qrSize,
              };
            }

            // Text layer: independent height and width adjustment (Figma style)
            return {
              ...l,
              x: newX,
              y: newY,
              width: newW,
              height: newH,
            };
          }),
        );
      };

      const onMouseUp = () => {
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
      };

      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [mode, artboardW, artboardH, setLayers, setSelectedLayerId],
  );

  return {
    handleLayerMouseDown,
    handleResizeMouseDown,
    snapGuides,
  };
}
