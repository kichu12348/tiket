import { useId } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { getImageUrl } from "@/constants/config";
import { useRegistrationModal } from "@/hooks/useRegistrationModal";
import { usePortalModal } from "@/hooks/usePortalModal";
import type { useCheckout } from "@/hooks/useCheckout";
import { generateBrandTheme } from "@/lib/color";
import type { AvailabilityTier } from "@/types/commerce";
import type { Event } from "@/types/event";
import { formatFriendlyDate } from "../../utils/formatters";
import ConfirmationStep from "./components/ConfirmationStep";
import OtpVerifyStep from "./components/OtpVerifyStep";
import SummaryPanel from "./components/SummaryPanel";
import YourInfoForm from "./components/YourInfoForm";
import { formatPrice } from "./functions/formUtils";
import { getQuoteBreakdown } from "./functions/quoteBreakdown";
import { getLowStockLabel } from "./functions/ticketBadge";
import type { RegistrationUser } from "./types";
import styles from "./RegistrationModal.module.css";

interface RegistrationModalProps {
  event: Event;
  isOpen: boolean;
  onClose: () => void;
  hasCoupons: boolean;
  tickets: AvailabilityTier[];
  selectedTicket: AvailabilityTier | null;
  onSelectTicket: (ticketId: string) => void;
  user: RegistrationUser | null;
  checkout: ReturnType<typeof useCheckout>;
  onUserVerified: (user: RegistrationUser) => void;
}

export default function RegistrationModal({
  event,
  isOpen,
  onClose,
  hasCoupons,
  tickets,
  selectedTicket,
  onSelectTicket,
  user,
  checkout,
  onUserVerified,
}: RegistrationModalProps) {
  const modal = useRegistrationModal({
    event,
    isOpen,
    ticket: selectedTicket,
    user,
    checkout,
    onUserVerified,
  });
  const { dialogRef, handleDialogKeyDown, requestClose } = usePortalModal({
    isOpen,
    canClose: !modal.inFlight,
    onClose,
  });
  const titleId = useId();

  if (!isOpen || typeof document === "undefined") return null;

  const themeStyle: CSSProperties = {
    ...generateBrandTheme(event.theme?.color),
    fontFamily: event.theme?.fontFamily,
  };
  const quote = modal.quote;
  const { orderQuote } = modal;

  return createPortal(
    <div
      className={styles.overlay}
      style={themeStyle}
      data-testid="registration-modal-root"
      onClick={(clickEvent) => {
        if (clickEvent.target === clickEvent.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={handleDialogKeyDown}
      >
        <div className={styles.topBar}>
          <h2 id={titleId} className={styles.topBarTitle}>
            Registration
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="Close"
            disabled={modal.inFlight}
            onClick={requestClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className={`${styles.body} scrollbar`}>
          {modal.view === "confirmation" ? (
            <ConfirmationStep
              eventTitle={event.title}
              status={modal.confirmation.status}
              ticketId={modal.confirmation.ticketId}
              alreadyRegistered={modal.confirmation.alreadyRegistered}
              onClose={onClose}
            />
          ) : (
            <div className={styles.split}>
              <div className={styles.summary}>
                <SummaryPanel
                  eventTitle={event.title}
                  eventImageUrl={
                    event.coverImage ? getImageUrl(event.coverImage) : ""
                  }
                  startLabel={formatFriendlyDate(event.startDate)}
                  tickets={tickets.map((tier) => ({
                    id: tier.id,
                    name: tier.name,
                    priceLabel: formatPrice(tier.price),
                    description: tier.description,
                    badge: getLowStockLabel(tier),
                  }))}
                  selectedTicketId={selectedTicket?.id ?? ""}
                  onSelectTicket={onSelectTicket}
                  isPaid={modal.isPaidTicket}
                  couponsEnabled={hasCoupons}
                  breakdown={quote ? getQuoteBreakdown(quote) : null}
                  isQuoteLoading={orderQuote.isLoading}
                  quoteError={orderQuote.quoteError}
                  onRetryQuote={() => void orderQuote.refreshQuote()}
                  appliedCode={orderQuote.appliedCode}
                  couponCode={orderQuote.couponCode}
                  onCouponCodeChange={orderQuote.setCouponCode}
                  onApplyCoupon={(code) => orderQuote.applyCoupon(code)}
                  onRemoveCoupon={() => void orderQuote.removeCoupon()}
                  couponError={orderQuote.couponError}
                  disabled={modal.inFlight || modal.view === "otp"}
                />
              </div>
              <div className={styles.main}>
                {modal.view === "otp" ? (
                  <OtpVerifyStep
                    email={modal.otp.email}
                    isLoading={modal.otp.isLoading}
                    error={modal.otp.error}
                    onVerify={(code) => void modal.otp.verifyCode(code)}
                    onResend={() => void modal.otp.resendCode()}
                    onBack={modal.otp.backToForm}
                  />
                ) : (
                  <YourInfoForm
                    showApprovalPill={modal.showApprovalPill}
                    isLoading={modal.isLoadingFields}
                    loadError={modal.fieldsError}
                    onRetry={() => void modal.retryFields()}
                    fields={modal.currentFields}
                    control={modal.control}
                    errors={modal.errors}
                    timezone={event.timezone}
                    currentPage={modal.currentPage}
                    maxPage={modal.maxPage}
                    isFirstPage={modal.isFirstPage}
                    isLastPage={modal.isLastPage}
                    onNext={() => void modal.goToNextPage()}
                    onBack={modal.goToPreviousPage}
                    ctaLabel={modal.ctaLabel}
                    ctaDisabled={modal.ctaDisabled}
                    isBusy={modal.inFlight}
                    onSubmit={() => void modal.submit()}
                    formError={modal.formError}
                  />
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
