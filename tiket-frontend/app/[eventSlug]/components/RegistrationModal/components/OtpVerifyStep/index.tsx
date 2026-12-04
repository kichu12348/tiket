import { useState } from "react";
import type { FormEvent } from "react";
import { AlertCircle, ChevronLeft, Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import styles from "./OtpVerifyStep.module.css";

const OTP_LENGTH = 6;

interface OtpVerifyStepProps {
  email: string;
  isLoading: boolean;
  error: string;
  onVerify: (code: string) => void;
  onResend: () => void;
  onBack: () => void;
}

export default function OtpVerifyStep({
  email,
  isLoading,
  error,
  onVerify,
  onResend,
  onBack,
}: OtpVerifyStepProps) {
  const [code, setCode] = useState("");
  const isComplete = code.length === OTP_LENGTH;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isComplete && !isLoading) onVerify(code);
  };

  return (
    <form className={styles.step} onSubmit={handleSubmit} noValidate>
      <button
        type="button"
        className={styles.backBtn}
        disabled={isLoading}
        onClick={onBack}
      >
        <ChevronLeft size={18} aria-hidden="true" />
        Back
      </button>

      <div className={styles.header}>
        <span className={styles.icon} aria-hidden="true">
          <Mail size={20} />
        </span>
        <h2 className={styles.title}>Verify your email</h2>
        <p className={styles.text}>
          We sent a 6-digit code to <strong>{email}</strong>. Enter it below to
          finish registering.
        </p>
      </div>

      <div className={styles.field}>
        <Label htmlFor="registration-otp-code" className={styles.label}>
          6-digit verification code
        </Label>
        <Input
          id="registration-otp-code"
          className={styles.input}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={OTP_LENGTH}
          placeholder="000000"
          value={code}
          disabled={isLoading}
          onChange={(event) =>
            setCode(event.target.value.replace(/\D/g, "").slice(0, OTP_LENGTH))
          }
        />
      </div>

      {error && (
        <div className={styles.error} role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <Button
        type="submit"
        className={styles.cta}
        disabled={!isComplete || isLoading}
      >
        {isLoading && <Loader2 size={16} className={styles.spin} />}
        Verify &amp; Continue
      </Button>

      <button
        type="button"
        className={styles.resendBtn}
        disabled={isLoading}
        onClick={onResend}
      >
        Resend code
      </button>
    </form>
  );
}
