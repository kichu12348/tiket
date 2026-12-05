import { useState, useRef, useEffect } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { Globe } from "lucide-react";
import styles from "./TimezonePicker.module.css";
import { timezones } from "./timeZones.json";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";

const POPULAR_TIMEZONES = timezones.map((tz) => ({
  label: `${tz.name} - ${tz.id.split("/").pop()?.replace(/_/g, " ")}`,
  offset: `GMT${tz.utc_offset}`,
}));

interface TimezonePickerProps {
  value?: string;
  disabled?: boolean;
  onChange?: (tz: string) => void;
}

// Keep focus in the search input: stop the menu's typeahead from swallowing
// keystrokes, but let the arrow keys move into the list.
const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") return;
  e.stopPropagation();
};

// Radix focuses an item on hover and refocuses the menu on leave, which would
// pull focus out of the search input while typing.
const keepFocus = (e: PointerEvent<HTMLElement>) => e.preventDefault();

export default function TimezonePicker({
  value,
  disabled = false,
  onChange,
}: TimezonePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const selectedItemRef = useRef<HTMLDivElement>(null);

  // Radix focuses the menu itself on open; move focus to the search input and
  // bring the selected timezone into view.
  useEffect(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(() => {
      searchRef.current?.focus();
      selectedItemRef.current?.scrollIntoView({
        behavior: "instant",
        block: "center",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);

  const filteredTz = POPULAR_TIMEZONES.filter(
    (tz) =>
      tz.label.toLowerCase().includes(search.toLowerCase()) ||
      tz.offset.toLowerCase().includes(search.toLowerCase()),
  );

  const selectedTz =
    POPULAR_TIMEZONES.find((t) => t.offset === value) ||
    POPULAR_TIMEZONES.find((t) => t.offset === "GMT+05:30") ||
    POPULAR_TIMEZONES[0];

  return (
    <div className={styles.container}>
      <DropdownMenu
        modal={false}
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) setSearch("");
        }}
      >
        <DropdownMenuTrigger asChild disabled={disabled}>
          <button
            type="button"
            className={styles.triggerBtn}
            disabled={disabled}
          >
            <Globe
              size={16}
              style={{ color: "var(--color-text-secondary)", flexShrink: 0 }}
            />
            <div className={styles.tzInfo}>
              <span className={styles.tzText}>{selectedTz.offset}</span>
              <span className={styles.tzSub}>
                {selectedTz.label.split(" - ")[1]}
              </span>
            </div>
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className={styles.popover}>
          <input
            ref={searchRef}
            type="text"
            className={styles.searchInput}
            placeholder="Search for a timezone"
            aria-label="Search timezones"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={handleSearchKeyDown}
          />
          <ScrollArea className={styles.scrollArea}>
            <div className={styles.list}>
              {filteredTz.map((tz, i) => {
                const isSelected = tz.label === selectedTz.label;
                return (
                  <DropdownMenuItem
                    key={i}
                    ref={isSelected ? selectedItemRef : null}
                    className={styles.tzItem}
                    data-selected={isSelected}
                    onPointerMove={keepFocus}
                    onPointerLeave={keepFocus}
                    onSelect={() => onChange?.(tz.offset)}
                  >
                    <span className={styles.tzLabel}>{tz.label}</span>
                    <span className={styles.tzOffset}>{tz.offset}</span>
                  </DropdownMenuItem>
                );
              })}
            </div>
          </ScrollArea>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
