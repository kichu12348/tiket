import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { FieldValues } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { checkRegistrationEmail } from "@/api/orders";
import { useEventFormFields } from "@/hooks/useEventFormFields";
import { useFormDraft } from "@/hooks/useFormDraft";
import { getErrorMessage } from "@/lib/errors";
import { loadRazorpayScript } from "@/lib/razorpay";
import { readFormDraft } from "@/lib/formDraft";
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
import { scrollToField } from "@/app/[eventSlug]/components/RegistrationModal/functions/scrollToField";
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
}

export function useRegistrationModal({
  event,
  isOpen,
  ticket,
  user,
  checkout,
}: UseRegistrationModalOptions) {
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
    getFieldState,
    clearErrors,
    setError,
    watch,
    formState: { errors },
  } = useForm<FieldValues>({
    resolver: zodResolver(schema),
    defaultValues: {},
    mode: "onBlur",
  });
  // A field is validated when it loses focus, and on Next/submit. Editing it
  // clears its own error until the next one of those.
  useEffect(() => {
    const subscription = watch((_values, { name, type }) => {
      if (name && type === "change") clearErrors(name);
    });
    return () => subscription.unsubscribe();
  }, [watch, clearErrors]);
  // Bumped on each failed attempt so the first failing field is scrolled to
  // the middle of the screen once its page has rendered.
  const [scrollRequest, setScrollRequest] = useState<{
    fieldId: string;
    nonce: number;
  } | null>(null);
  useEffect(() => {
    if (scrollRequest) scrollToField(scrollRequest.fieldId);
  }, [scrollRequest]);
  const requestScrollTo = useCallback((fieldId: string) => {
    setScrollRequest((previous) => ({
      fieldId,
      nonce: (previous?.nonce ?? 0) + 1,
    }));
  }, []);

  // Prefill once when the fields arrive and only then reveal them, so the
  // inputs mount with their values. Answers saved in local storage win over
  // the account prefill. Later answers are never overwritten.
  const [isPrefilled, setIsPrefilled] = useState(false);
  useEffect(() => {
    if (!fieldsState.isLoaded || isPrefilled) return;
    const saved = readFormDraft(
      event.id,
      formFields.map((field) => field.id),
    );
    reset({ ...getPrefillValues(formFields, user), ...saved });
    setIsPrefilled(true);
  }, [fieldsState.isLoaded, isPrefilled, formFields, user, reset, event.id]);
  const { clearDraft } = useFormDraft(event.id, watch, isPrefilled);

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
  // Fetch Razorpay's checkout script as the paid form opens, not on every page.
  useEffect(() => {
    if (isOpen && isPaidTicket) void loadRazorpayScript().catch(() => {});
  }, [isOpen, isPaidTicket]);
  const quote = isPaidTicket ? orderQuote.quote : null;
  const isFree = quote ? quote.totalPaise === 0 : !isPaidTicket;

  const [completed, setCompleted] = useState(false);
  const [formError, setFormError] = useState("");
  const [isCheckingEmail, setIsCheckingEmail] = useState(false);
  // Set only for a guest, so the thank-you can say where the pass was sent.
  const [guestEmail, setGuestEmail] = useState("");

  const inFlight = checkout.isSubmitting || isCheckingEmail;
  const activeOrder = checkout.activeOrder;
  const view: RegistrationModalStep =
    completed || activeOrder ? "confirmation" : "form";

  // A signed-in buyer orders as themselves. A guest orders with their name and
  // email; the server attaches the order to the account for that email.
  const runCheckout = useCallback(
    async (buyer: RegistrationUser, asGuest = false): Promise<boolean> => {
      if (!ticketId) return false;
      const succeeded = await checkout.submitCheckout(
        {
          eventId: event.id,
          ticketTypeId: ticketId,
          formResponses: buildFormResponses(formFields, getValues(), ticketId),
          code: orderQuote.appliedCode || undefined,
          ...(asGuest
            ? { guest: { name: buyer.name, email: buyer.email } }
            : {}),
        },
        buyer,
      );
      if (succeeded) {
        clearDraft();
        setCompleted(true);
      }
      return succeeded;
    },
    [
      checkout,
      clearDraft,
      event.id,
      formFields,
      getValues,
      orderQuote.appliedCode,
      ticketId,
    ],
  );

  const goToNextPage = useCallback(async () => {
    const valid = await trigger(currentFields.map((field) => field.id));
    if (valid) {
      setPageIndex(safePageIndex + 1);
      return;
    }
    const first = currentFields.find((field) => getFieldState(field.id).error);
    if (first) requestScrollTo(first.id);
  }, [currentFields, getFieldState, requestScrollTo, safePageIndex, trigger]);

  const goToPreviousPage = useCallback(() => {
    setPageIndex(Math.max(safePageIndex - 1, 0));
  }, [safePageIndex]);

  // Puts a server-side rejection on the field it belongs to and scrolls there.
  const showFieldError = useCallback(
    (fieldId: string, message: string) => {
      setError(fieldId, { type: "server", message });
      const target = pageNumbers.findIndex((page) =>
        (pages[page] ?? []).some((field) => field.id === fieldId),
      );
      if (target >= 0) setPageIndex(target);
      requestScrollTo(fieldId);
    },
    [pageNumbers, pages, requestScrollTo, setError],
  );

  const submit = useCallback(async () => {
    if (!ticket || inFlight) return;
    setFormError("");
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
      if (target >= 0) {
        setPageIndex(target);
        const firstField = (pages[pageNumbers[target]] ?? []).find((field) =>
          failing.has(field.id),
        );
        if (firstField) requestScrollTo(firstField.id);
      }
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
    if (!attendee.name) {
      setFormError("Enter your name to continue.");
      return;
    }
    if (!attendee.email) {
      setFormError("Enter your email to continue.");
      return;
    }
    // Ask the server before registering whether this email may join.
    setIsCheckingEmail(true);
    try {
      await checkRegistrationEmail(event.id, attendee.email);
    } catch (err) {
      const message =
        getErrorMessage(err) || "We could not check this email. Try again.";
      const emailField = formFields.find(
        (field) =>
          field.fieldType === "email" || field.name.toLowerCase() === "email",
      );
      if (emailField) showFieldError(emailField.id, message);
      else setFormError(message);
      return;
    } finally {
      setIsCheckingEmail(false);
    }
    setGuestEmail(attendee.email);
    await runCheckout(
      { id: "", name: attendee.name, email: attendee.email },
      true,
    );
  }, [
    event.id,
    formFields,
    getValues,
    inFlight,
    pageNumbers,
    pages,
    requestScrollTo,
    runCheckout,
    schema,
    showFieldError,
    ticket,
    trigger,
    user,
    visibleFields,
  ]);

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
    formError: formError || checkout.errorMessage,
    confirmation: {
      guestEmail,
      status: activeOrder?.status ?? checkout.orderResponse?.order.status,
      // A guest's pass sits behind sign in, so there is nothing to link to.
      ticketId: guestEmail
        ? null
        : (checkout.completedTicketId ?? activeOrder?.ticketId ?? null),
      alreadyRegistered: Boolean(activeOrder) && !checkout.orderResponse,
    },
  };
}
