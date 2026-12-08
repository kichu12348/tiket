import type { SubmitEvent } from "react";
import type { Control, FieldErrors, FieldValues } from "react-hook-form";
import { AlertCircle, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import type { FormField } from "@/types/form";
import DynamicField from "../fields/DynamicField";
import styles from "./YourInfoForm.module.css";

interface YourInfoFormProps {
  showApprovalPill: boolean;
  isLoading: boolean;
  loadError: string;
  onRetry: () => void;
  fields: FormField[];
  control: Control<FieldValues>;
  errors: FieldErrors<FieldValues>;
  timezone: string;
  currentPage: number;
  maxPage: number;
  isFirstPage: boolean;
  isLastPage: boolean;
  onNext: () => void;
  onBack: () => void;
  ctaLabel: string;
  ctaDisabled: boolean;
  isBusy: boolean;
  onSubmit: () => void;
  formError: string;
}

export default function YourInfoForm({
  showApprovalPill,
  isLoading,
  loadError,
  onRetry,
  fields,
  control,
  errors,
  timezone,
  currentPage,
  maxPage,
  isFirstPage,
  isLastPage,
  onNext,
  onBack,
  ctaLabel,
  ctaDisabled,
  isBusy,
  onSubmit,
  formError,
}: YourInfoFormProps) {
  const paginated = maxPage > 1;

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (paginated && !isLastPage) onNext();
    else if (!ctaDisabled) onSubmit();
  };

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <div className={styles.heading}>
        <h2 className={styles.title}>Registration</h2>
        {showApprovalPill && (
          <span className={styles.pill}>Pending organizer approval</span>
        )}
        {paginated && !isLoading && !loadError && (
          <span className={styles.pageIndicator}>
            Step {currentPage} of {maxPage}
          </span>
        )}
      </div>

      {isLoading ? (
        <div
          className={styles.skeleton}
          aria-busy="true"
          aria-label="Loading form"
        >
          <Skeleton className={styles.skeletonField} />
          <Skeleton className={styles.skeletonField} />
          <Skeleton className={styles.skeletonField} />
          <Skeleton className={styles.skeletonCta} />
        </div>
      ) : loadError ? (
        <div className={styles.error} role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{loadError}</span>
          <Button
            type="button"
            variant="secondary"
            className={styles.retryBtn}
            onClick={onRetry}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          <div className={styles.fields}>
            {fields.map((field) => {
              const error = errors[field.id];
              return (
                <div
                  key={field.id}
                  className={styles.fieldGroup}
                  data-field-id={field.id}
                >
                  {field.fieldType !== "checkbox" && (
                    <Label
                      htmlFor={`field-${field.id}`}
                      className={styles.label}
                    >
                      {field.label}
                      {field.isRequired && (
                        <span className={styles.required}>*</span>
                      )}
                    </Label>
                  )}
                  <DynamicField
                    field={field}
                    control={control}
                    error={error}
                    timezone={timezone}
                  />
                  {error && (
                    <span className={styles.fieldError}>
                      <AlertCircle size={12} aria-hidden="true" />
                      {String(error.message ?? "This field is required")}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {formError && (
            <div className={styles.error} role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className={styles.actions}>
            {paginated && !isFirstPage && (
              <Button
                type="button"
                variant="secondary"
                className={styles.secondaryBtn}
                disabled={isBusy}
                onClick={onBack}
              >
                <ChevronLeft size={18} aria-hidden="true" />
                Back
              </Button>
            )}
            {paginated && !isLastPage ? (
              <Button
                key="next"
                type="button"
                className={styles.cta}
                disabled={isBusy}
                onClick={onNext}
              >
                Next
                <ChevronRight size={18} aria-hidden="true" />
              </Button>
            ) : (
              // Separate element from Next: if React reused that DOM button and
              // flipped it to type="submit" while the Next click was still being
              // handled, the browser would submit the form when the click ended.
              <Button
                key="submit"
                type="submit"
                className={styles.cta}
                disabled={ctaDisabled}
              >
                {isBusy && <Loader2 size={16} className={styles.spin} />}
                {ctaLabel}
              </Button>
            )}
          </div>
        </>
      )}
    </form>
  );
}
