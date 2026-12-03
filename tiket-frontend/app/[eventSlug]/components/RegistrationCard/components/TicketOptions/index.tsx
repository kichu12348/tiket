import { Check } from "lucide-react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { AvailabilityTier } from "@/types/commerce";
import { formatTicketPrice } from "../../functions/formatTicketPrice";
import styles from "./TicketOptions.module.css";

interface TicketOptionsProps {
  rows: {
    tier: AvailabilityTier;
    selectable: boolean;
    status: string | null;
  }[];
  selectedId?: string;
  onSelect: (id: string) => void;
  requireApproval: boolean;
}

export default function TicketOptions({
  rows,
  selectedId,
  onSelect,
  requireApproval,
}: TicketOptionsProps) {
  return (
    <RadioGroup
      className={styles.rows}
      aria-label="Ticket type"
      value={selectedId ?? ""}
      onValueChange={onSelect}
    >
      {rows.map(({ tier, selectable, status }) => (
        <RadioGroupItem
          key={tier.id}
          value={tier.id}
          disabled={!selectable}
          className={styles.radio}
        >
          <span className={styles.check} aria-hidden="true">
            <Check size={13} />
          </span>
          <span className={styles.meta}>
            <span className={styles.name}>{tier.name}</span>
            {status ? (
              <span className={styles.badge}>{status}</span>
            ) : (
              requireApproval &&
              Number(tier.price) === 0 && (
                <span className={styles.badge}>Approval Required</span>
              )
            )}
          </span>
          <span className={styles.price}>{formatTicketPrice(tier.price)}</span>
        </RadioGroupItem>
      ))}
    </RadioGroup>
  );
}