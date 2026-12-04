import React, { useState, useRef, useEffect } from "react";
import { Pipette } from "lucide-react";
import { HexColorPicker } from "react-colorful";
import styles from "./ColorPicker.module.css";
import { useDebounced } from "@/lib/clientUtils";
import { generateBrandTheme } from "@/lib/color";

interface ColorPickerProps {
  value: string;
  onChange: (color: string) => void;
  bgRef?: React.RefObject<HTMLDivElement | null>;
  reset?: () => void;
  swatches?: string[];
}

const PRESET_COLORS = [
  "#f44336",
  "#e91e63",
  "#9c27b0",
  "#673ab7",
  "#3f51b5",
  "#2196f3",
  "#03a9f4",
  "#00bcd4",
  "#009688",
  "#4caf50",
  "#8bc34a",
  "#cddc39",
  "#ffeb3b",
  "#ffc107",
  "#ff9800",
  "#ff5722",
  "#795548",
  "#607d8b",
  "#000000",
  "#ffffff",
];

export default function ColorPicker({
  value,
  onChange,
  bgRef,
  reset,
  swatches,
}: ColorPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [hexInput, setHexInput] = useState(value?.replace("#", "") || "000000");

  const debouncedOnChange = useDebounced(onChange, 500);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const [previousValue, setPreviousValue] = useState(value);
  if (value !== previousValue) {
    setPreviousValue(value);
    setHexInput(value?.replace("#", "") || "000000");
  }

  const applyBrandPreview = (color: string) => {
    const el = bgRef?.current;
    if (!el) return;
    for (const [key, val] of Object.entries(generateBrandTheme(color))) {
      el.style.setProperty(key, val);
    }
  };

  const handleHexInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newHex = e.target.value.replace(/[^0-9A-Fa-f]/g, "");
    setHexInput(newHex);
    if (newHex.length === 6 || newHex.length === 3) {
      const color = `#${newHex}`;
      debouncedOnChange(color);
      applyBrandPreview(color);
    }
  };

  const handleColorChange = (newColor: string) => {
    debouncedOnChange(newColor);
    setHexInput(newColor.replace("#", ""));
    applyBrandPreview(newColor);
  };

  return (
    <div className={styles.container} ref={containerRef}>
      <button
        type="button"
        className={styles.triggerBtn}
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className={styles.triggerInfo}>
          <div
            className={styles.colorPreview}
            style={{ backgroundColor: value }}
          />
          <div className={styles.triggerLabel}>
            <span>Theme Color</span>
            <span>{value || "Default"}</span>
          </div>
        </div>
        <Pipette size={16} className={styles.icon} />
      </button>

      {isOpen && (
        <div className={styles.popover}>
          <HexColorPicker
            color={value || "#000000"}
            onChange={handleColorChange}
          />

          <div className={styles.hexRow}>
            <span className={styles.hexHash}>#</span>
            <input
              type="text"
              className={styles.hexInput}
              value={hexInput || "#000000"}
              onChange={handleHexInputChange}
              maxLength={6}
            />
          </div>

          {swatches && swatches.length > 0 && (
            <div className={styles.swatches}>
              {swatches.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={styles.swatchCircle}
                  style={{ backgroundColor: c }}
                  onClick={() => handleColorChange(c)}
                  aria-label={`Select extracted color ${c}`}
                />
              ))}
            </div>
          )}

          <div className={styles.presets}>
            {PRESET_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={styles.presetSwatch}
                style={{ backgroundColor: c }}
                onClick={() => handleColorChange(c)}
                aria-label={`Select color ${c}`}
              />
            ))}
          </div>
          {reset && (
            <button type="button" onClick={reset} className={styles.resetBtn}>
              Reset to Image Color
            </button>
          )}
        </div>
      )}
    </div>
  );
}
