import { useState, useMemo, useEffect, useCallback } from "react";
import { Link } from "@tanstack/react-router";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FiCheckCircle, FiArrowRight } from "react-icons/fi";
import { Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";

import { useCheckout } from "@/hooks/useCheckout";
import { useAvailability } from "@/hooks/useAvailability";
import { useOrderQuote } from "@/hooks/useOrderQuote";
import { validateRegistrationResponses } from "@/lib/validators/registration.validator";
import CheckoutReview from "../CheckoutReview";
import GuestOtpModal from "../GuestOtpModal";
import type { RegistrationFormProps, RegistrationUser } from "./types";
import {
  buildZodSchema,
  getSharedFieldAction,
  formatPrice,
  normalizeAndSortFormFields,
  buildFormResponses,
} from "./utils";

import ApprovalBanner from "./ApprovalBanner";
import FormFieldsSection from "./FormFieldsSection";
import AttendeePreview from "./AttendeePreview";
import EmptyState from "./EmptyState";
import {
  getRegistrationSearch,
  resolveRegistrationTicket,
} from "./functions/registrationTickets";

import styles from "./RegistrationForm.module.css";

export default function RegistrationForm({
  event,
  user,
  ticketTypes,
  formFields,
  selection: { t, ticketTypeId, ticket_id } = {},
}: RegistrationFormProps) {
  const [currentUser, setCurrentUser] = useState<RegistrationUser | null>(user);
  useEffect(() => {
    setCurrentUser(user);
  }, [user]);

  const checkout = useCheckout(event.id, currentUser);
  const { availability } = useAvailability(event.id);
  const selectionSearch = useMemo(
    () => ({ t, ticketTypeId, ticket_id }),
    [t, ticketTypeId, ticket_id],
  );
  const returnSearch = getRegistrationSearch(selectionSearch);
  const { ticket, stale, canChange } = useMemo(
    () => resolveRegistrationTicket(selectionSearch, ticketTypes, availability),
    [selectionSearch, ticketTypes, availability],
  );
  const ticketId = ticket?.id;
  const ticketIds = useMemo(() => (ticketId ? [ticketId] : []), [ticketId]);
  const [currentStep, setCurrentStep] = useState<"form" | "checkout">("form");
  const storageKey = `${currentUser?.id || "guest"}_${event.id}`;
  const [validationErrors, setValidationErrors] = useState<
    Record<string, string>
  >({});
  const [currentPage, setCurrentPage] = useState(1);
  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);

  // ── Normalize 0-indexed page numbers & sort fields ─────────────────────────
  const normalizedFormFields = useMemo(
    () => normalizeAndSortFormFields(formFields),
    [formFields],
  );

  const defaultValues = useMemo(() => {
    const defaults: Record<string, string> = {};
    for (const f of normalizedFormFields) {
      if (f.name === "email" || f.fieldType === "email") {
        defaults[f.id] = currentUser?.email || "";
      } else if (f.name === "name") {
        defaults[f.id] = currentUser?.name || "";
      } else if (f.name === "phone" || f.fieldType === "phone") {
        defaults[f.id] =
          currentUser &&
          "phone" in currentUser &&
          typeof currentUser.phone === "string"
            ? currentUser.phone
            : "";
      }
    }
    return defaults;
  }, [normalizedFormFields, currentUser]);

  const schema = useMemo(
    () => buildZodSchema(normalizedFormFields, ticketIds),
    [normalizedFormFields, ticketIds],
  );

  const {
    control,
    trigger,
    reset,
    formState: { errors: formErrors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onBlur",
  });

  const formValues = useWatch({ control });

  const answers = useMemo(() => {
    const map = new Map<string, string>();
    for (const [key, val] of Object.entries(formValues || {})) {
      if (val !== undefined && val !== null) {
        map.set(
          key,
          Array.isArray(val) ? JSON.stringify(val) : String(val).trim(),
        );
      }
    }
    return map;
  }, [formValues]);

  const visibleFormFields = useMemo(
    () =>
      normalizedFormFields.flatMap((field) => {
        const action = getSharedFieldAction(field, answers, ticketIds);
        return action === "hide"
          ? []
          : [{ ...field, isRequired: action === "require" }];
      }),
    [normalizedFormFields, answers, ticketIds],
  );

  const maxPage =
    visibleFormFields.length > 0
      ? Math.max(...visibleFormFields.map((field) => field.page))
      : 0;
  const pages = useMemo(() => {
    const grouped: Record<number, typeof visibleFormFields> = {};
    for (const field of visibleFormFields) {
      (grouped[field.page] ??= []).push(field);
    }
    return grouped;
  }, [visibleFormFields]);

  const ticketFormResponses = useMemo(
    () => buildFormResponses(normalizedFormFields, formValues, ticketId),
    [normalizedFormFields, formValues, ticketId],
  );
  const orderQuote = useOrderQuote({
    enabled: currentStep === "checkout" && Boolean(ticketId),
    eventId: event.id,
    ticketTypeId: ticketId ?? null,
    formResponses: ticketFormResponses,
  });
  const { setCouponCode: setQuoteCouponCode } = orderQuote;

  useEffect(() => {
    try {
      const item = localStorage.getItem(storageKey);
      if (!item) return;
      const parsed: unknown = JSON.parse(item);
      if (!parsed || typeof parsed !== "object") return;
      if ("couponCode" in parsed && typeof parsed.couponCode === "string") {
        setQuoteCouponCode(parsed.couponCode);
      }
      if (
        "formResponses" in parsed &&
        parsed.formResponses &&
        typeof parsed.formResponses === "object"
      ) {
        reset({ ...defaultValues, ...parsed.formResponses });
      }
    } catch {}
  }, [storageKey, defaultValues, reset, setQuoteCouponCode]);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({
            formResponses: formValues,
            couponCode: orderQuote.couponCode,
            updatedAt: Date.now(),
          }),
        );
      } catch {}
    }, 400);
    return () => clearTimeout(timer);
  }, [storageKey, formValues, orderQuote.couponCode]);

  const showApprovalBanner =
    event.requireApproval &&
    ticket !== null &&
    (orderQuote.quote
      ? orderQuote.quote.totalPaise === 0
      : Number(ticket.price) === 0);

  // Extract attendee name/email/phone from form fields + authenticated user
  const attendeeDetails = useMemo(() => {
    const findValue = (matcher: (name: string, type: string) => boolean) => {
      for (const field of normalizedFormFields) {
        if (matcher(field.name.toLowerCase(), field.fieldType)) {
          const val = formValues?.[field.id];
          if (typeof val === "string" && val.trim()) {
            return val.trim();
          }
        }
      }
      return "";
    };

    const formName = findValue((name) => name === "name");
    const formEmail = findValue(
      (name, type) => name === "email" || type === "email",
    );
    const formPhone = findValue(
      (name, type) => name === "phone" || type === "phone",
    );

    return {
      name: formName || currentUser?.name || "",
      email: formEmail || currentUser?.email || "",
      phone:
        formPhone ||
        (currentUser &&
        "phone" in currentUser &&
        typeof currentUser.phone === "string"
          ? currentUser.phone
          : ""),
    };
  }, [normalizedFormFields, formValues, currentUser]);

  // ── Pagination handlers ───────────────────────────────────────────────────
  const handleNextPage = async () => {
    const fieldIds = (pages[currentPage] ?? []).map((f) => f.id);
    const valid = await trigger(fieldIds);
    if (valid) setCurrentPage((p) => p + 1);
  };

  const handleBackPage = () => setCurrentPage((p) => p - 1);

  const handleContinueToReview = async () => {
    const result = validateRegistrationResponses(visibleFormFields, formValues);
    setValidationErrors(result.errors);
    if (result.success && (await trigger())) setCurrentStep("checkout");
  };

  const executeCheckout = useCallback(
    async (authenticatedUser: RegistrationUser) => {
      if (!ticketId) return;
      await checkout.submitCheckout(
        {
          eventId: event.id,
          ticketTypeId: ticketId,
          formResponses: ticketFormResponses,
          code: orderQuote.appliedCode || undefined,
        },
        authenticatedUser,
      );
    },
    [ticketId, ticketFormResponses, checkout, event.id, orderQuote.appliedCode],
  );

  const handleFinalSubmit = async () => {
    if (!ticketId) return;
    if (!currentUser) {
      setIsOtpModalOpen(true);
      return;
    }
    await executeCheckout(currentUser);
  };

  const handleOtpVerified = async (verifiedUser: RegistrationUser) => {
    setCurrentUser(verifiedUser);
    setIsOtpModalOpen(false);
    const existingOrder = await checkout.refreshActiveOrder();
    if (existingOrder) return;
    await executeCheckout(verifiedUser);
  };

  const orderStatus =
    checkout.activeOrder?.status ?? checkout.orderResponse?.order.status;
  const effectiveTicketId =
    checkout.completedTicketId || checkout.activeOrder?.ticketId;
  const alreadyRegistered =
    Boolean(checkout.activeOrder) && !checkout.orderResponse;
  const isPendingApproval = orderStatus === "pending_approval";
  const isConfirmed =
    orderStatus === "completed" || Boolean(checkout.completedTicketId);

  if (alreadyRegistered || isPendingApproval || isConfirmed) {
    const showPass =
      Boolean(effectiveTicketId) && isConfirmed && !isPendingApproval;
    return (
      <div className={styles.successCard}>
        <div className={styles.successIconWrapper}>
          <FiCheckCircle size={32} />
        </div>
        <h2 className={styles.successTitle}>
          {alreadyRegistered
            ? "Already Registered"
            : isPendingApproval
              ? "Registration Submitted"
              : "Registration Confirmed!"}
        </h2>
        <p className={styles.successSubtitle}>
          {alreadyRegistered
            ? isPendingApproval
              ? "You are already registered for this event. Your registration is awaiting approval by the organizer."
              : "You are already registered for this event."
            : isPendingApproval
              ? "Your registration is awaiting approval by the organizer. You will be notified once reviewed."
              : "Your entry pass has been issued and is ready for the event."}
        </p>
        {showPass && effectiveTicketId ? (
          <Link
            to="/passes/$ticketId"
            params={{ ticketId: effectiveTicketId }}
            className={styles.successPassBtn}
          >
            <Ticket size={16} />
            <span>View Entry Pass</span>
          </Link>
        ) : (
          <Link
            to="/$eventSlug"
            params={{ eventSlug: event.slug }}
            className={styles.successPassBtn}
          >
            <span>Return to Event</span>
          </Link>
        )}
      </div>
    );
  }

  if (!ticket) {
    return (
      <EmptyState
        slug={event.slug}
        search={returnSearch}
        stale={stale}
        canChange={canChange}
      />
    );
  }

  const signInSearch = new URLSearchParams();
  if (returnSearch.t) signInSearch.set("t", returnSearch.t);
  const returnUrl = `/${event.slug}/form${signInSearch.size ? `?${signInSearch}` : ""}`;

  // ── Render Form ────────────────────────────────────────────────────────────
  return (
    <div className={styles.form}>
      {/* Step Breadcrumbs */}
      <div
        className={styles.stepBar}
        role="navigation"
        aria-label="Registration Steps"
      >
        <div
          className={`${styles.stepItem} ${currentStep === "form" ? styles.stepItemActive : currentStep === "checkout" ? styles.stepItemDone : ""}`}
          onClick={() => setCurrentStep("form")}
        >
          <span
            className={`${styles.stepNumber} ${currentStep === "form" ? styles.stepNumberActive : ""}`}
          >
            1
          </span>
          <span>Details</span>
        </div>
        <span className={styles.stepDivider}>/</span>
        <div
          className={`${styles.stepItem} ${currentStep === "checkout" ? styles.stepItemActive : ""}`}
        >
          <span
            className={`${styles.stepNumber} ${currentStep === "checkout" ? styles.stepNumberActive : ""}`}
          >
            2
          </span>
          <span>Review</span>
        </div>
      </div>

      {showApprovalBanner && <ApprovalBanner />}

      {currentStep === "form" && (
        <>
          <div className={styles.selectedTicketBar}>
            <div className={styles.ticketBarLeft}>
              <div className={styles.ticketBarIcon}>
                <Ticket size={16} />
              </div>
              <div className={styles.ticketBarMeta}>
                <span className={styles.ticketBarLabel}>
                  Selected Pass
                </span>
                <span className={styles.ticketBarName}>{ticket.name}</span>
              </div>
            </div>
            <div className={styles.ticketBarRight}>
              <span className={styles.ticketBarPrice}>{formatPrice(ticket.price)}</span>
              {canChange && (
                <Link
                  to="/$eventSlug"
                  params={{ eventSlug: event.slug }}
                  search={returnSearch}
                  className={styles.changeTicketBtn}
                >
                  Change Ticket
                </Link>
              )}
            </div>
          </div>

          {currentUser === null && (
            <div className={styles.ticketBarLabel}>
              Already registered?{" "}
              <Link
                to="/signin"
                search={{ redirect: returnUrl }}
                style={{ textDecoration: "underline" }}
              >
                Sign in
              </Link>
            </div>
          )}

          {visibleFormFields.length > 0 ? (
            <FormFieldsSection
              fields={visibleFormFields}
              currentPage={currentPage}
              maxPage={maxPage}
              pages={pages}
              control={control}
              errors={formErrors}
              timezone={event.timezone}
              onNext={handleNextPage}
              onBack={handleBackPage}
            />
          ) : currentUser ? (
            <AttendeePreview user={currentUser} />
          ) : null}

          {Object.keys(validationErrors).length > 0 && (
            <div className={styles.errorBanner} role="alert">
              <span>
                Please check the required fields:{" "}
                {Object.values(validationErrors).slice(0, 2).join(", ")}
              </span>
            </div>
          )}

          <Button
            type="button"
            onClick={handleContinueToReview}
            className={styles.submitBtn}
          >
            <span>Continue to Review</span>
            <FiArrowRight size={16} />
          </Button>
        </>
      )}

      {/* ── STEP 3: Checkout Review ───────────────────────────────────────── */}
      {currentStep === "checkout" && (
        <>
          <CheckoutReview
            selectedTicket={ticket}
            attendee={attendeeDetails}
            quote={orderQuote.quote}
            isQuoteLoading={orderQuote.isLoading}
            quoteError={orderQuote.quoteError}
            onRetryQuote={() => void orderQuote.refreshQuote()}
            couponCode={orderQuote.couponCode}
            onCouponChange={orderQuote.setCouponCode}
            appliedCoupon={orderQuote.appliedCoupon}
            onApplyCoupon={orderQuote.applyCoupon}
            onRemoveCoupon={orderQuote.removeCoupon}
            isApplyingCoupon={orderQuote.isLoading}
            couponError={orderQuote.couponError}
            onEditDetails={() => setCurrentStep("form")}
            onSubmit={handleFinalSubmit}
            isSubmitting={checkout.isSubmitting}
            errorMessage={checkout.errorMessage}
            requireApproval={showApprovalBanner}
          />
          {(orderQuote.quoteError || checkout.errorMessage) && (
            <Link
              to="/$eventSlug"
              params={{ eventSlug: event.slug }}
              search={returnSearch}
              className={styles.changeTicketBtn}
            >
              Return to ticket selection
            </Link>
          )}
        </>
      )}

      <GuestOtpModal
        isOpen={isOtpModalOpen}
        onClose={() => setIsOtpModalOpen(false)}
        initialEmail={attendeeDetails.email}
        initialName={attendeeDetails.name}
        onVerified={handleOtpVerified}
      />
    </div>
  );
}
