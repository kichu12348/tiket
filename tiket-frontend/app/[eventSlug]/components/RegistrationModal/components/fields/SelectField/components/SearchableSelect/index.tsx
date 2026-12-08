import { useState } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { MAX_CUSTOM_ANSWER_LENGTH } from "../../functions/customAnswer";
import styles from "./SearchableSelect.module.css";

interface SearchableSelectProps {
  id: string;
  choices: string[];
  value: string[];
  onChange: (next: string[]) => void;
  multiple: boolean;
  allowCustom: boolean;
  /** Most answers a multi select accepts; null means no limit. */
  max: number | null;
  /** A single select can be unselected by choosing its value again. */
  clearable: boolean;
  invalid?: boolean;
}

export default function SearchableSelect({
  id,
  choices,
  value,
  onChange,
  multiple,
  allowCustom,
  max,
  clearable,
  invalid = false,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [navigated, setNavigated] = useState(false);

  // Guest-written answers that are already picked stay in the list so they can be unpicked.
  const options = [...choices, ...value.filter((v) => !choices.includes(v))];
  const trimmed = query.trim();
  const canAdd =
    allowCustom &&
    trimmed.length > 0 &&
    trimmed.length <= MAX_CUSTOM_ANSWER_LENGTH &&
    !options.some((option) => option.toLowerCase() === trimmed.toLowerCase());
  const atMax = multiple && max != null && value.length >= max;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    setNavigated(false);
    if (!next) setQuery("");
  };

  const choose = (option: string) => {
    if (multiple) {
      if (value.includes(option)) onChange(value.filter((v) => v !== option));
      else if (!atMax) onChange([...value, option]);
      setQuery("");
      return;
    }
    if (value[0] === option) {
      if (clearable) onChange([]);
    } else {
      onChange([option]);
    }
    handleOpenChange(false);
  };

  return (
    <Popover modal open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-invalid={invalid || undefined}
          className={styles.trigger}
          data-empty={value.length === 0}
        >
          {value.length === 0 ? (
            <span className={styles.placeholder}>
              {multiple ? "Select options" : "Select an option"}
            </span>
          ) : multiple ? (
            <span className={styles.chips}>
              {value.map((item) => (
                <span key={item} className={styles.chip}>
                  {item}
                </span>
              ))}
            </span>
          ) : (
            <span className={styles.single}>{value[0]}</span>
          )}
          <ChevronDown size={16} className={styles.chevron} aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="z-[9999] w-(--radix-popover-trigger-width) min-w-[220px] gap-0 p-0"
      >
        <Command
          className={styles.command}
          data-navigated={navigated}
          onPointerMove={() => setNavigated(true)}
          onKeyDown={() => setNavigated(true)}
        >
          <CommandInput
            className="text-base"
            placeholder="Search..."
            value={query}
            onValueChange={setQuery}
            maxLength={MAX_CUSTOM_ANSWER_LENGTH}
          />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            <CommandGroup>
              {options.map((option) => {
                const selected = value.includes(option);
                return (
                  <CommandItem
                    key={option}
                    value={option}
                    disabled={!selected && atMax}
                    data-checked={selected}
                    onSelect={() => choose(option)}
                  >
                    <Check
                      size={16}
                      aria-hidden="true"
                      className={selected ? styles.checkOn : styles.checkOff}
                    />
                    <span className={styles.optionText}>{option}</span>
                  </CommandItem>
                );
              })}
              {canAdd && (
                <CommandItem
                  value={`__add__${trimmed}`}
                  forceMount
                  disabled={atMax}
                  onSelect={() => choose(trimmed)}
                >
                  <Plus size={16} aria-hidden="true" />
                  <span className={styles.optionText}>Add &ldquo;{trimmed}&rdquo;</span>
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}