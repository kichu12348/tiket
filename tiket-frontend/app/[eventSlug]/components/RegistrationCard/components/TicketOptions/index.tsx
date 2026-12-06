import { CheckCircle2 } from "lucide-react";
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
const LOW_STOCK_THRESHOLD = 5;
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
      {rows.map(({ tier, selectable, status }) => {
        const remaining = tier.remaining;
        const lowStock =
          selectable &&
          remaining != null &&
          remaining > 0 &&
          remaining <= LOW_STOCK_THRESHOLD;
        const needsApproval = requireApproval && Number(tier.price) === 0;
        return (
          <RadioGroupItem
            key={tier.id}
            value={tier.id}
            disabled={!selectable}
            className={styles.radio}
          >
            <span className={styles.check} aria-hidden="true">
              <CheckCircle2
                size={20}
                fill="currentColor"
                stroke="var(--color-surface-dim)"
              />
            </span>
            <span className={styles.meta}>
              <span className={styles.titleLine}>
                <span className={styles.name}>{tier.name}</span>
                {status ? (
                  <span className={styles.badge}>{status}</span>
                ) : (
                  <>
                    {lowStock && (
                      <span className={styles.badge}>{remaining} Left</span>
                    )}
                    {needsApproval && (
                      <span className={styles.badge}>Approval Required</span>
                    )}
                  </>
                )}
              </span>
              {tier.description && (
                <span className={styles.description}>{tier.description}</span>
              )}
            </span>
            <span className={styles.price}>
              {formatTicketPrice(tier.price)}
            </span>
          </RadioGroupItem>
        );
      })}
    </RadioGroup>
  );
}
