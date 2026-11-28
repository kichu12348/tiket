import { useCallback, useEffect, useRef, useState } from "react";
import { FiAlertCircle, FiLoader, FiMail } from "react-icons/fi";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { API_ENDPOINTS } from "@/constants/config";
import { useAuth } from "@/hooks/useAuth";
import api from "@/lib/api";
import type { RegistrationUser } from "../RegistrationForm/types";
import styles from "./GuestOtpModal.module.css";

export interface GuestOtpModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialEmail: string;
  initialName: string;
  onVerified: (user: RegistrationUser) => Promise<void> | void;
}

type ModalStep = "details" | "otp";

export default function GuestOtpModal({
  isOpen,
  onClose,
  initialEmail,
  initialName,
  onVerified,
}: GuestOtpModalProps) {
  const { sendOtp, verifyOtp, isLoading, error, setError } = useAuth();
  const [step, setStep] = useState<ModalStep>("details");
  const [email, setEmail] = useState(initialEmail);
  const [name, setName] = useState(initialName);
  const [otp, setOtp] = useState("");
  const [needsName, setNeedsName] = useState(!initialName.trim());
  const [localError, setLocalError] = useState("");
  const wasOpenRef = useRef(false);
  const setErrorRef = useRef(setError);
  setErrorRef.current = setError;

  const triggerSendOtp = useCallback(
    async (targetEmail: string, targetName: string) => {
      setLocalError("");
      setError("");
      const trimmedEmail = targetEmail.trim();
      const trimmedName = targetName.trim();

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setLocalError("Please enter a valid email address.");
        setStep("details");
        return;
      }

      const res = await sendOtp(trimmedEmail, trimmedName || undefined);
      if (res.success) {
        setStep("otp");
      } else if (res.needsName) {
        setNeedsName(true);
        setStep("details");
        setLocalError("Please enter your name to create your pass.");
      }
    },
    [sendOtp, setError],
  );

  const triggerSendOtpRef = useRef(triggerSendOtp);
  triggerSendOtpRef.current = triggerSendOtp;

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      setOtp("");
      setLocalError("");
      setErrorRef.current("");
      return;
    }

    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const trimmedEmail = initialEmail.trim();
    const trimmedName = initialName.trim();
    setEmail(trimmedEmail);
    setName(trimmedName);
    setNeedsName(!trimmedName);
    setOtp("");
    setLocalError("");
    setErrorRef.current("");

    if (trimmedEmail && trimmedName) {
      setStep("otp");
      void triggerSendOtpRef.current(trimmedEmail, trimmedName);
    } else {
      setStep("details");
    }
  }, [isOpen, initialEmail, initialName]);

  const handleSendDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (needsName && !name.trim()) {
      setLocalError("Please enter your full name.");
      return;
    }
    await triggerSendOtp(email, name);
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError("");
    const trimmedOtp = otp.trim();
    if (trimmedOtp.length < 4) {
      setLocalError("Enter the 6-digit verification code.");
      return;
    }

    const trimmedEmail = email.trim();
    const res = await verifyOtp(trimmedEmail, trimmedOtp);
    if (!res.success) return;

    let verifiedUser: RegistrationUser = {
      id: "",
      name: name.trim() || trimmedEmail.split("@")[0] || "Guest",
      email: trimmedEmail,
    };

    try {
      const meRes = await api.get<{ user?: RegistrationUser }>(
        API_ENDPOINTS.AUTH.ME,
      );
      if (meRes.data?.user?.id) {
        verifiedUser = meRes.data.user;
      }
    } catch {
      // Token is already set; fallback allows checkout submission to proceed
    }

    await onVerified(verifiedUser);
  };

  const displayError = localError || error;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Verify your email"
      width="420px"
    >
      <div className={styles.container}>
        {step === "details" ? (
          <form onSubmit={handleSendDetails} className={styles.form}>
            <p className={styles.description}>
              We&apos;ll send a 6-digit verification code to issue your event
              pass.
            </p>

            <div className={styles.fieldGroup}>
              <label htmlFor="guest-otp-email" className={styles.label}>
                Email address
              </label>
              <Input
                id="guest-otp-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                disabled={isLoading}
                required
              />
            </div>

            {(needsName || !initialName.trim()) && (
              <div className={styles.fieldGroup}>
                <label htmlFor="guest-otp-name" className={styles.label}>
                  Full name
                </label>
                <Input
                  id="guest-otp-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  disabled={isLoading}
                  required
                />
              </div>
            )}

            {displayError && (
              <div className={styles.errorBanner} role="alert">
                <FiAlertCircle size={15} />
                <span>{displayError}</span>
              </div>
            )}

            <Button
              type="submit"
              disabled={isLoading || !email.trim()}
              className={styles.primaryBtn}
            >
              {isLoading ? (
                <>
                  <FiLoader size={15} className="animate-spin" />
                  <span>Sending code…</span>
                </>
              ) : (
                "Send verification code"
              )}
            </Button>
          </form>
        ) : (
          <form onSubmit={handleVerify} className={styles.form}>
            <div className={styles.emailSummary}>
              <FiMail size={15} />
              <span>Code sent to {email}</span>
              <button
                type="button"
                onClick={() => setStep("details")}
                disabled={isLoading}
                className={styles.linkBtn}
              >
                Change
              </button>
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="guest-otp-code" className={styles.label}>
                6-digit verification code
              </label>
              <Input
                id="guest-otp-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                disabled={isLoading}
                className={styles.otpInput}
              />
            </div>

            {displayError && (
              <div className={styles.errorBanner} role="alert">
                <FiAlertCircle size={15} />
                <span>{displayError}</span>
              </div>
            )}

            <Button
              type="submit"
              disabled={isLoading || otp.trim().length < 6}
              className={styles.primaryBtn}
            >
              {isLoading ? (
                <>
                  <FiLoader size={15} className="animate-spin" />
                  <span>Verifying…</span>
                </>
              ) : (
                "Verify & Continue"
              )}
            </Button>

            <div className={styles.footerRow}>
              <button
                type="button"
                onClick={() => void triggerSendOtp(email, name)}
                disabled={isLoading}
                className={styles.resendBtn}
              >
                Resend code
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
