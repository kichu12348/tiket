import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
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
  description?: string | null;
  badge?: string | null;
}

interface SummaryPanelProps {
  eventTitle: string;
  eventImageUrl: string;
  startLabel: string;
  tickets: SummaryTicket[];
  selectedTicketId: string;
  onSelectTicket: (ticketId: string) => void;
  isPaid: boolean;
  couponsEnabled: boolean;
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
  couponsEnabled,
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
        <Collapsible
          open={isSwitcherOpen}
          onOpenChange={setIsSwitcherOpen}
          className={styles.ticketWrap}
        >
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className={styles.ticketRow}
              disabled={disabled}
            >
              <span className={styles.label}>Ticket</span>
              <span className={styles.ticketValue}>
                {selected?.name}
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className={
                    isSwitcherOpen ? styles.chevronOpen : styles.chevron
                  }
                />
              </span>
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className={styles.switcherContent}>
            <RadioGroup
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
                  <span className={styles.check} aria-hidden="true">
                    <CheckCircle2
                      size={18}
                      fill="currentColor"
                      stroke="var(--color-surface-dim)"
                    />
                  </span>
                  <span className={styles.optionMeta}>
                    <span className={styles.optionTitle}>
                      <span className={styles.optionName}>{ticket.name}</span>
                      {ticket.badge && (
                        <span className={styles.badge}>{ticket.badge}</span>
                      )}
                    </span>
                    {ticket.description && (
                      <span className={styles.optionDescription}>
                        {ticket.description}
                      </span>
                    )}
                  </span>
                  <span className={styles.optionPrice}>
                    {ticket.priceLabel}
                  </span>
                </RadioGroupItem>
              ))}
            </RadioGroup>
          </CollapsibleContent>
        </Collapsible>
      ) : (
        <div className={styles.ticketRow}>
          <span className={styles.label}>Ticket</span>
          <span className={styles.ticketValue}>{selected?.name}</span>
        </div>
      )}{" "}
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

          {couponsEnabled && !appliedCode && (
            <Collapsible
              open={isCouponOpen}
              onOpenChange={setIsCouponOpen}
              className={styles.couponWrap}
            >
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className={styles.couponTrigger}
                  disabled={disabled}
                >
                  Add a coupon
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className={styles.couponContent}>
                <div className={styles.coupon}>
                  <div className={styles.couponRow}>
                    <Input
                      className={styles.couponInput}
                      aria-label="Coupon code"
                      placeholder="Coupon code"
                      maxLength={64}
                      value={couponCode}
                      disabled={disabled || isQuoteLoading}
                      onChange={(event) =>
                        onCouponCodeChange(event.target.value)
                      }
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      className={styles.applyBtn}
                      disabled={
                        disabled || isQuoteLoading || !couponCode.trim()
                      }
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
              </CollapsibleContent>
            </Collapsible>
          )}
        </div>
      )}
    </section>
  );
}
