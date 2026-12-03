import { FiAlertCircle, FiCheck, FiEdit2, FiLoader, FiX } from "react-icons/fi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TicketType } from "@/types/ticketType";
import type { Quote, QuoteCoupon } from "@/types/commerce";
import { formatPrice } from "../RegistrationForm/utils";
import type { RegistrationTicketLine } from "../RegistrationForm/functions/registrationTickets";
import styles from "./CheckoutReview.module.css";

const money = (paise: number, currency = "INR") =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
  }).format(paise / 100);

export interface CheckoutReviewProps {
  selectedTicket?: TicketType | null;
  ticketLines?: RegistrationTicketLine[];
  attendee: {
    name: string;
    email: string;
    phone?: string;
  };
  quote: Quote | null;
  isQuoteLoading?: boolean;
  quoteError?: string;
  onRetryQuote?: () => void;
  couponCode: string;
  onCouponChange: (code: string) => void;
  appliedCoupon: QuoteCoupon | null;
  onApplyCoupon: (code: string) => Promise<boolean | void>;
  onRemoveCoupon: () => Promise<void> | void;
  isApplyingCoupon?: boolean;
  couponError?: string;
  onEditDetails?: () => void;
  onSubmit: () => Promise<void> | void;
  isSubmitting?: boolean;
  errorMessage?: string;
  requireApproval?: boolean;
}

export default function CheckoutReview({
  selectedTicket,
  ticketLines = selectedTicket ? [{ ticket: selectedTicket, quantity: 1 }] : [],
  attendee,
  quote,
  isQuoteLoading = false,
  quoteError = "",
  onRetryQuote,
  couponCode,
  onCouponChange,
  appliedCoupon,
  onApplyCoupon,
  onRemoveCoupon,
  isApplyingCoupon = false,
  couponError = "",
  onEditDetails,
  onSubmit,
  isSubmitting = false,
  errorMessage = "",
  requireApproval = false,
}: CheckoutReviewProps) {
  const lines = quote?.lines ?? [];
  const currency = quote?.currency || "INR";

  const sum = (
    key: "unitPricePaise" | "discountPaise" | "ticketTaxPaise",
  ) => lines.reduce((total, line) => total + (line[key] || 0), 0);

  const subtotalPaise = sum("unitPricePaise");
  const discountPaise = sum("discountPaise");
  const ticketTaxPaise = sum("ticketTaxPaise");

  const passedItems = lines.filter((line) => line.passFeeToCustomer !== false);
  const passedPlatformFeePaise = passedItems.reduce(
    (total, line) => total + (line.platformFeePaise || 0),
    0,
  );
  const passedFeeTaxPaise = passedItems.reduce(
    (total, line) => total + (line.feeTaxPaise || 0),
    0,
  );

  const totalPaise = quote?.totalPaise ?? 0;
  const isFree = quote ? totalPaise === 0 : false;
  const showCouponBox =
    ticketLines.some(({ ticket }) => Number(ticket.price) > 0 || ticket.isHidden) ||
    Boolean(appliedCoupon);

  const handleApplyClick = async () => {
    const trimmed = couponCode.trim();
    if (!trimmed) return;
    await onApplyCoupon(trimmed);
  };

  return (
    <section className={styles.card} aria-live="polite">
      <div className={styles.headerRow}>
        <div>
          <h2 className={styles.title}>Review & Confirm</h2>
          <p className={styles.subtitle}>
            Please verify your details and ticket selection before completing
            your order.
          </p>
        </div>
      </div>

      {/* Attendee Details Summary */}
      <div className={styles.sectionBlock}>
        <span className={styles.sectionLabel}>Attendee Details</span>
        <div className={styles.attendeeCard}>
          <div className={styles.attendeeMeta}>
            <span className={styles.attendeeName}>
              {attendee.name || "Guest Attendee"}
            </span>
            <span className={styles.attendeeContact}>
              {attendee.email || "Email verified at next step"}
              {attendee.phone ? ` • ${attendee.phone}` : ""}
            </span>
          </div>
          {onEditDetails && (
            <button
              type="button"
              onClick={onEditDetails}
              className={styles.editBtn}
            >
              <FiEdit2 size={13} />
              <span>Edit Details</span>
            </button>
          )}
        </div>
      </div>

      {/* Selected Ticket Summary */}
      {ticketLines.length > 0 && (
        <div className={styles.sectionBlock}>
          <span className={styles.sectionLabel}>Ticket Selection</span>
          {ticketLines.map(({ ticket, quantity }) => (
            <div key={ticket.id} className={styles.ticketSummaryCard}>
              <span className={styles.ticketName}>{ticket.name}{quantity > 1 && ` × ${quantity}`}</span>
              <span className={styles.ticketPrice}>{formatPrice(ticket.price)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Coupon Code Section */}
      {showCouponBox && (
        <div className={styles.sectionBlock}>
          <span className={styles.sectionLabel}>Coupon / Access Code</span>
          <div className={styles.couponRow}>
            <Input
              value={couponCode}
              onChange={(e) => onCouponChange(e.target.value)}
              placeholder="Enter coupon code"
              maxLength={64}
              disabled={isApplyingCoupon || isSubmitting}
              className={styles.couponInput}
            />
            <Button
              type="button"
              variant="secondary"
              onClick={handleApplyClick}
              disabled={!couponCode.trim() || isApplyingCoupon || isSubmitting}
              className={styles.applyBtn}
            >
              {isApplyingCoupon ? (
                <>
                  <FiLoader size={14} className="animate-spin" />
                  <span>Applying…</span>
                </>
              ) : (
                "Apply"
              )}
            </Button>
          </div>
          {appliedCoupon && (
            <div className={styles.couponAppliedRow}>
              <span className={styles.couponSuccess}>
                <FiCheck size={14} />
                <span>Code {appliedCoupon.code} applied</span>
              </span>
              <button
                type="button"
                onClick={() => void onRemoveCoupon()}
                disabled={isApplyingCoupon || isSubmitting}
                className={styles.removeCouponBtn}
                aria-label="Remove coupon"
              >
                <FiX size={13} />
                <span>Remove</span>
              </button>
            </div>
          )}
          {couponError && (
            <div className={styles.errorBanner} role="alert">
              <FiAlertCircle size={14} />
              <span>{couponError}</span>
            </div>
          )}
        </div>
      )}

      {/* Server-Computed Price Breakdown */}
      {isQuoteLoading && !quote ? (
        <div className={styles.loadingBreakdown}>
          <FiLoader size={16} className="animate-spin" />
          <span>Calculating order total…</span>
        </div>
      ) : quote ? (
        <dl className={styles.breakdown}>
          <div>
            <dt>Subtotal</dt>
            <dd>
              {subtotalPaise === 0 ? "Free" : money(subtotalPaise, currency)}
            </dd>
          </div>

          {discountPaise > 0 && (
            <div className={styles.discountRow}>
              <dt>
                Discount
                {appliedCoupon ? ` (${appliedCoupon.code})` : ""}
              </dt>
              <dd>−{money(discountPaise, currency)}</dd>
            </div>
          )}

          {ticketTaxPaise > 0 && (
            <div>
              <dt>GST / Tax</dt>
              <dd>{money(ticketTaxPaise, currency)}</dd>
            </div>
          )}

          {passedPlatformFeePaise > 0 && (
            <div>
              <dt>Platform fee</dt>
              <dd>{money(passedPlatformFeePaise, currency)}</dd>
            </div>
          )}

          {passedFeeTaxPaise > 0 && (
            <div>
              <dt>Fee tax</dt>
              <dd>{money(passedFeeTaxPaise, currency)}</dd>
            </div>
          )}

          <div className={styles.totalRow}>
            <dt>Total Amount</dt>
            <dd>{isFree ? "Free" : money(totalPaise, currency)}</dd>
          </div>
        </dl>
      ) : null}

      {quoteError && (
        <div className={styles.errorBanner} role="alert">
          <FiAlertCircle size={15} />
          <span>{quoteError}</span>
          {onRetryQuote && (
            <button
              type="button"
              onClick={onRetryQuote}
              className={styles.retryBtn}
            >
              Retry
            </button>
          )}
        </div>
      )}

      {errorMessage && (
        <div className={styles.errorBanner} role="alert">
          <FiAlertCircle size={15} />
          <span>{errorMessage}</span>
        </div>
      )}

      <Button
        id="submit-registration-btn"
        type="button"
        disabled={isSubmitting || isQuoteLoading || !quote}
        onClick={() => void onSubmit()}
        className={styles.submitBtn}
      >
        {isSubmitting ? (
          <>
            <FiLoader size={16} className="animate-spin" />
            <span>Processing order…</span>
          </>
        ) : !quote ? (
          "Unavailable"
        ) : isFree ? (
          requireApproval ? (
            "Request to Join"
          ) : (
            "Register Now"
          )
        ) : (
          `Pay ${money(totalPaise, currency)}`
        )}
      </Button>
    </section>
  );
}
