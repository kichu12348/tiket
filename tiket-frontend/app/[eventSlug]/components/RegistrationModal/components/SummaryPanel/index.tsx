import { useId, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPaise } from "../../functions/formatMoney";
import type { QuoteBreakdown } from "../../functions/quoteBreakdown";
import styles from "./SummaryPanel.module.css";

export interface SummaryTicket {
  id: string;
  name: string;
  priceLabel: string;
}

interface SummaryPanelProps {
  eventTitle: string;
  eventImageUrl: string;
  startLabel: string;
  tickets: SummaryTicket[];
  selectedTicketId: string;
  onSelectTicket: (ticketId: string) => void;
  isPaid: boolean;
  breakdown: QuoteBreakdown | null;
  isQuoteLoading: boolean;
  quoteError: string;
  onRetryQuote: () => void;
  appliedCode: string;
  couponCode: string;
  onCouponCodeChange: (code: string) => void;
  onApplyCoupon: (code: string) => Promise<boolean>;
  onRemoveCoupon: () => void;
  couponError: string;
  disabled: boolean;
}

export default function SummaryPanel({
  eventTitle,
  eventImageUrl,
  startLabel,
  tickets,
  selectedTicketId,
  onSelectTicket,
  isPaid,
  breakdown,
  isQuoteLoading,
  quoteError,
  onRetryQuote,
  appliedCode,
  couponCode,
  onCouponCodeChange,
  onApplyCoupon,
  onRemoveCoupon,
  couponError,
  disabled,
}: SummaryPanelProps) {
  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
  const [isCouponOpen, setIsCouponOpen] = useState(false);
  const switcherId = useId();
  const selected = tickets.find((ticket) => ticket.id === selectedTicketId);
  const canSwitch = tickets.length > 1;
  const currency = breakdown?.currency ?? "INR";
  const money = (paise: number) => formatPaise(paise, currency);

  const handleApply = async () => {
    const applied = await onApplyCoupon(couponCode.trim());
    if (applied) setIsCouponOpen(false);
  };

  return (
    <section className={styles.panel} aria-label="Order summary">
      <header className={styles.event}>
        {eventImageUrl ? (
          <img className={styles.thumb} src={eventImageUrl} alt="" />
        ) : (
          <span className={styles.thumb} aria-hidden="true" />
        )}
        <div className={styles.eventText}>
          <strong className={styles.eventTitle}>{eventTitle}</strong>
          <span className={styles.eventDate}>{startLabel}</span>
        </div>
      </header>

      <div className={styles.divider} />

      {canSwitch ? (
        <button
          type="button"
          className={styles.ticketRow}
          aria-expanded={isSwitcherOpen}
          aria-controls={switcherId}
          disabled={disabled}
          onClick={() => setIsSwitcherOpen((open) => !open)}
        >
          <span className={styles.label}>Ticket</span>
          <span className={styles.ticketValue}>
            {selected?.name}
            <ChevronDown
              size={16}
              aria-hidden="true"
              className={isSwitcherOpen ? styles.chevronOpen : styles.chevron}
            />
          </span>
        </button>
      ) : (
        <div className={styles.ticketRow}>
          <span className={styles.label}>Ticket</span>
          <span className={styles.ticketValue}>{selected?.name}</span>
        </div>
      )}

      {canSwitch && isSwitcherOpen && (
        <RadioGroup
          id={switcherId}
          className={styles.switcher}
          aria-label="Ticket type"
          value={selectedTicketId}
          disabled={disabled}
          onValueChange={(ticketId) => {
            onSelectTicket(ticketId);
            setIsSwitcherOpen(false);
          }}
        >
          {tickets.map((ticket) => (
            <RadioGroupItem
              key={ticket.id}
              value={ticket.id}
              className={styles.switchOption}
            >
              <span className={styles.optionName}>{ticket.name}</span>
              <span className={styles.optionPrice}>{ticket.priceLabel}</span>
            </RadioGroupItem>
          ))}
        </RadioGroup>
      )}

      {isPaid && (
        <div className={styles.pricing}>
          {quoteError && (
            <div className={styles.error} role="alert">
              <span>{quoteError}</span>
              <button
                type="button"
                className={styles.linkBtn}
                onClick={onRetryQuote}
              >
                Retry
              </button>
              {appliedCode && (
                <button
                  type="button"
                  className={styles.linkBtn}
                  disabled={disabled}
                  onClick={onRemoveCoupon}
                >
                  Remove coupon
                </button>
              )}
            </div>
          )}

          {!breakdown && isQuoteLoading && (
            <div className={styles.loading} aria-busy="true">
              <Skeleton className={styles.skeletonLine} />
              <Skeleton className={styles.skeletonLine} />
              <Skeleton className={styles.skeletonTotal} />
            </div>
          )}

          {breakdown && (
            <dl className={styles.rows}>
              <div className={styles.row}>
                <dt>Subtotal</dt>
                <dd>{money(breakdown.subtotalPaise)}</dd>
              </div>
              {breakdown.taxPaise > 0 && (
                <div className={styles.row}>
                  <dt>Tax</dt>
                  <dd>{money(breakdown.taxPaise)}</dd>
                </div>
              )}
              {breakdown.platformFeePaise > 0 && (
                <div className={styles.row}>
                  <dt>Platform Fee</dt>
                  <dd>{money(breakdown.platformFeePaise)}</dd>
                </div>
              )}
              {breakdown.feeTaxPaise > 0 && (
                <div className={styles.row}>
                  <dt>Fee Tax</dt>
                  <dd>{money(breakdown.feeTaxPaise)}</dd>
                </div>
              )}
              {breakdown.gatewayFeePaise > 0 && (
                <div className={styles.row}>
                  <dt>Payment Gateway Fee</dt>
                  <dd>{money(breakdown.gatewayFeePaise)}</dd>
                </div>
              )}
              {(breakdown.discountPaise > 0 || appliedCode) && (
                <div className={styles.row}>
                  <dt className={styles.discountLabel}>
                    Discount{appliedCode ? ` (${appliedCode})` : ""}
                    <button
                      type="button"
                      className={styles.removeBtn}
                      aria-label="Remove coupon"
                      disabled={disabled}
                      onClick={onRemoveCoupon}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </dt>
                  <dd>
                    {breakdown.discountPaise > 0
                      ? `-${money(breakdown.discountPaise)}`
                      : "Applied"}
                  </dd>
                </div>
              )}
              <div className={styles.divider} />
              <div className={`${styles.row} ${styles.total}`}>
                <dt>Total</dt>
                <dd>{money(breakdown.totalPaise)}</dd>
              </div>
            </dl>
          )}

          {!appliedCode && !isCouponOpen && (
            <button
              type="button"
              className={styles.couponTrigger}
              disabled={disabled}
              onClick={() => setIsCouponOpen(true)}
            >
              Add a coupon
            </button>
          )}

          {!appliedCode && isCouponOpen && (
            <div className={styles.coupon}>
              <div className={styles.couponRow}>
                <Input
                  className={styles.couponInput}
                  aria-label="Coupon code"
                  placeholder="Coupon code"
                  maxLength={64}
                  value={couponCode}
                  disabled={disabled || isQuoteLoading}
                  onChange={(event) => onCouponCodeChange(event.target.value)}
                />
                <Button
                  type="button"
                  variant="secondary"
                  className={styles.applyBtn}
                  disabled={disabled || isQuoteLoading || !couponCode.trim()}
                  onClick={() => void handleApply()}
                >
                  Apply
                </Button>
              </div>
              {couponError && (
                <p className={styles.couponError} role="alert">
                  {couponError}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
