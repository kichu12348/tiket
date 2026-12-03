import { Check, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { AvailabilityTier } from "@/types/commerce";
import type { TicketCart } from "../../../../utils/ticketSelection";
import { formatTicketPrice } from "../../functions/formatTicketPrice";
import styles from "./TicketOptions.module.css";

interface TicketOptionsProps {
  mode: "radio" | "quantity";
  rows: { tier: AvailabilityTier; limit: number; status: string | null }[];
  selectedId?: string;
  onSelect: (id: string) => void;
  cart: TicketCart;
  atOrderLimit: boolean;
  onChangeQuantity: (id: string, difference: number) => void;
  requireApproval: boolean;
}

export default function TicketOptions({
  mode,
  rows,
  selectedId,
  onSelect,
  cart,
  atOrderLimit,
  onChangeQuantity,
  requireApproval,
}: TicketOptionsProps) {
  if (mode === "radio") {
    return (
      <RadioGroup
        className={styles.rows}
        aria-label="Ticket type"
        value={selectedId ?? ""}
        onValueChange={onSelect}
      >
        {rows.map(({ tier, limit, status }) => (
          <RadioGroupItem
            key={tier.id}
            value={tier.id}
            disabled={limit <= 0}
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
            <span className={styles.price}>
              {formatTicketPrice(tier.price)}
            </span>
          </RadioGroupItem>
        ))}
      </RadioGroup>
    );
  }

  return (
    <ul className={styles.rows} aria-label="Ticket quantities">
      {rows.map(({ tier, limit, status }) => {
        const quantity =
          cart.find((item) => item.ticketTypeId === tier.id)?.quantity ?? 0;
        const price = formatTicketPrice(tier.price);
        return (
          <li
            key={tier.id}
            className={styles.quantityRow}
            data-selected={quantity > 0}
            data-unavailable={limit <= 0}
          >
            <div className={styles.meta}>
              <div className={styles.nameLine}>
                <span className={styles.name}>{tier.name}</span>
                {status && <span className={styles.badge}>{status}</span>}
              </div>
              <span className={styles.price}>{price}</span>
              {tier.description && (
                <span className={styles.description}>{tier.description}</span>
              )}
            </div>
            <div className={styles.stepper}>
              {quantity > 0 && (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-lg"
                    className={styles.step}
                    aria-label={`Remove one ${tier.name} (${price})`}
                    onClick={() => onChangeQuantity(tier.id, -1)}
                  >
                    <Minus aria-hidden="true" />
                  </Button>
                  <output
                    className={styles.count}
                    aria-label={`${tier.name} quantity`}
                  >
                    {quantity}
                  </output>
                </>
              )}
              <Button
                type="button"
                variant="secondary"
                size="icon-lg"
                className={styles.step}
                aria-label={`Add one ${tier.name} (${price})`}
                disabled={atOrderLimit || quantity >= limit}
                onClick={() => onChangeQuantity(tier.id, 1)}
              >
                <Plus aria-hidden="true" />
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
