import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { FieldValues } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { getMe } from "@/api/auth";
import { useAuth } from "@/hooks/useAuth";
import { useEventFormFields } from "@/hooks/useEventFormFields";
import { useOrderQuote } from "@/hooks/useOrderQuote";
import type { useCheckout } from "@/hooks/useCheckout";
import { validateRegistrationResponses } from "@/lib/validators/registration.validator";
import {
  buildFormResponses,
  buildZodSchema,
  getSharedFieldAction,
  groupFieldsByPage,
  normalizeAndSortFormFields,
} from "@/app/[eventSlug]/components/RegistrationModal/functions/formUtils";
import {
  getAttendeeDetails,
  getPrefillValues,
  toAnswerMap,
} from "@/app/[eventSlug]/components/RegistrationModal/functions/attendee";
import { formatPaise } from "@/app/[eventSlug]/components/RegistrationModal/functions/formatMoney";
import type {
  RegistrationModalStep,
  RegistrationUser,
} from "@/app/[eventSlug]/components/RegistrationModal/types";
import type { AvailabilityTier } from "@/types/commerce";
import type { Event } from "@/types/event";

type CheckoutController = ReturnType<typeof useCheckout>;

interface UseRegistrationModalOptions {
  event: Event;
  isOpen: boolean;
  ticket: AvailabilityTier | null;
  user: RegistrationUser | null;
  checkout: CheckoutController;
  onUserVerified: (user: RegistrationUser) => void;
}

export function useRegistrationModal({
  event,
  isOpen,
  ticket,
  user,
  checkout,
  onUserVerified,
}: UseRegistrationModalOptions) {
  const auth = useAuth();
  const fieldsState = useEventFormFields(event.id, isOpen);
  const formFields = useMemo(
    () => normalizeAndSortFormFields(fieldsState.fields),
    [fieldsState.fields],
  );

  const ticketId = ticket?.id;
  const ticketIds = useMemo(() => (ticketId ? [ticketId] : []), [ticketId]);
  const schema = useMemo(
    () => buildZodSchema(formFields, ticketIds),
    [formFields, ticketIds],
  );

  const {
    control,
    reset,
    trigger,
    getValues,
    formState: { errors },
  } = useForm<FieldValues>({
    resolver: zodResolver(schema),
    defaultValues: {},
    mode: "onBlur",
  });

  // Prefill once when the fields arrive and only then reveal them, so the
  // inputs mount with their values. Later answers are never overwritten.
  const [isPrefilled, setIsPrefilled] = useState(false);
  useEffect(() => {
    if (!fieldsState.isLoaded || isPrefilled) return;
    reset(getPrefillValues(formFields, user));
    setIsPrefilled(true);
  }, [fieldsState.isLoaded, isPrefilled, formFields, user, reset]);

  const watchedValues = useWatch({ control });
  const answers = useMemo(() => toAnswerMap(watchedValues), [watchedValues]);
  const visibleFields = useMemo(
    () =>
      formFields.flatMap((field) => {
        const action = getSharedFieldAction(field, answers, ticketIds);
        return action === "hide"
          ? []
          : [{ ...field, isRequired: action === "require" }];
      }),
    [formFields, answers, ticketIds],
  );

  // Pages are walked by position so hidden pages never show an empty step.
  const { pages, maxPage } = useMemo(
    () => groupFieldsByPage(visibleFields),
    [visibleFields],
  );
  const pageNumbers = useMemo(
    () =>
      Object.keys(pages)
        .map(Number)
        .sort((a, b) => a - b),
    [pages],
  );
  const [pageIndex, setPageIndex] = useState(0);
  const safePageIndex = Math.min(pageIndex, Math.max(pageNumbers.length - 1, 0));
  const currentPage = pageNumbers[safePageIndex] ?? 1;
  const currentFields = pages[currentPage] ?? [];
  const isFirstPage = safePageIndex === 0;
  const isLastPage = safePageIndex >= pageNumbers.length - 1;

  // Pricing. Live answers are deliberately not sent so typing never re-quotes.
  const isPaidTicket = ticket ? Number(ticket.price) > 0 : false;
  const orderQuote = useOrderQuote({
    enabled: isOpen && isPaidTicket && Boolean(ticketId),
    eventId: event.id,
    ticketTypeId: ticketId ?? null,
  });
  const quote = isPaidTicket ? orderQuote.quote : null;
  const isFree = quote ? quote.totalPaise === 0 : !isPaidTicket;

  const [step, setStep] = useState<Exclude<RegistrationModalStep, "confirmation">>(
    "form",
  );
  const [completed, setCompleted] = useState(false);
  const [otpEmail, setOtpEmail] = useState("");
  const [formError, setFormError] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);

  const inFlight = checkout.isSubmitting || auth.isLoading || isVerifying;
  const activeOrder = checkout.activeOrder;
  const view: RegistrationModalStep =
    completed || activeOrder ? "confirmation" : step;

  const runCheckout = useCallback(
    async (buyer: RegistrationUser): Promise<boolean> => {
      if (!ticketId) return false;
      const succeeded = await checkout.submitCheckout(
        {
          eventId: event.id,
          ticketTypeId: ticketId,
          formResponses: buildFormResponses(formFields, getValues(), ticketId),
          code: orderQuote.appliedCode || undefined,
        },
        buyer,
      );
      if (succeeded) setCompleted(true);
      else setStep("form");
      return succeeded;
    },
    [checkout, event.id, formFields, getValues, orderQuote.appliedCode, ticketId],
  );

  const goToNextPage = useCallback(async () => {
    const valid = await trigger(currentFields.map((field) => field.id));
    if (valid) setPageIndex(safePageIndex + 1);
  }, [currentFields, safePageIndex, trigger]);

  const goToPreviousPage = useCallback(() => {
    setPageIndex(Math.max(safePageIndex - 1, 0));
  }, [safePageIndex]);

  const submit = useCallback(async () => {
    if (!ticket || inFlight) return;
    setFormError("");
    auth.setError("");
    const values = getValues();
    const manual = validateRegistrationResponses(visibleFields, values);
    const parsed = schema.safeParse(values);
    if (!manual.success || !parsed.success) {
      await trigger();
      const failing = new Set<string>(Object.keys(manual.errors));
      if (!parsed.success) {
        for (const issue of parsed.error.issues) failing.add(String(issue.path[0]));
      }
      const target = pageNumbers.findIndex((page) =>
        (pages[page] ?? []).some((field) => failing.has(field.id)),
      );
      if (target >= 0) setPageIndex(target);
      const details = Object.values(manual.errors).slice(0, 2).join(", ");
      setFormError(
        details
          ? `Please check the required fields: ${details}`
          : "Please check the highlighted fields.",
      );
      return;
    }

    if (user) {
      await runCheckout(user);
      return;
    }

    const attendee = getAttendeeDetails(formFields, values, null);
    const sent = await auth.sendOtp(attendee.email, attendee.name || undefined);
    if (sent.success) {
      setOtpEmail(attendee.email);
      setStep("otp");
    } else if (sent.needsName) {
      setFormError("Enter your name to continue.");
    }
  }, [
    auth,
    formFields,
    getValues,
    inFlight,
    pageNumbers,
    pages,
    runCheckout,
    schema,
    ticket,
    trigger,
    user,
    visibleFields,
  ]);

  const verifyCode = useCallback(
    async (code: string) => {
      setIsVerifying(true);
      try {
        const verified = await auth.verifyOtp(otpEmail, code);
        if (!verified.success) return;
        const attendee = getAttendeeDetails(formFields, getValues(), null);
        const profile = await getMe();
        const buyer: RegistrationUser = profile
          ? { id: profile.id, name: profile.name, email: profile.email }
          : {
              id: "",
              name: attendee.name || otpEmail.split("@")[0] || "Guest",
              email: otpEmail,
            };
        onUserVerified(buyer);
        const existing = await checkout.refreshActiveOrder();
        if (existing) return;
        await runCheckout(buyer);
      } finally {
        setIsVerifying(false);
      }
    },
    [auth, checkout, formFields, getValues, onUserVerified, otpEmail, runCheckout],
  );

  const resendCode = useCallback(async () => {
    const attendee = getAttendeeDetails(formFields, getValues(), null);
    await auth.sendOtp(otpEmail, attendee.name || undefined);
  }, [auth, formFields, getValues, otpEmail]);

  const backToForm = useCallback(() => {
    auth.setError("");
    setStep("form");
  }, [auth]);

  const ctaLabel = isFree
    ? event.requireApproval
      ? "Request to Join"
      : "Register"
    : quote
      ? `Pay ${formatPaise(quote.totalPaise, quote.currency)}`
      : "Pay";
  const ctaDisabled =
    !ticket ||
    !isPrefilled ||
    inFlight ||
    (isPaidTicket && (!quote || orderQuote.isLoading));

  return {
    view,
    inFlight,
    isOpen,
    isFree,
    isPaidTicket,
    showApprovalPill: event.requireApproval && isFree,
    ctaLabel,
    ctaDisabled,
    // fields
    isLoadingFields: isOpen && !isPrefilled && !fieldsState.error,
    fieldsError: fieldsState.error,
    retryFields: fieldsState.retry,
    control,
    errors,
    currentFields,
    currentPage,
    maxPage,
    isFirstPage,
    isLastPage,
    goToNextPage,
    goToPreviousPage,
    // pricing
    quote,
    orderQuote,
    // actions
    submit,
    formError: formError || auth.error || checkout.errorMessage,
    otp: {
      email: otpEmail,
      isLoading: auth.isLoading || isVerifying,
      error: auth.error,
      verifyCode,
      resendCode,
      backToForm,
    },
    confirmation: {
      status: activeOrder?.status ?? checkout.orderResponse?.order.status,
      ticketId: checkout.completedTicketId ?? activeOrder?.ticketId ?? null,
      alreadyRegistered: Boolean(activeOrder) && !checkout.orderResponse,
    },
  };
}
