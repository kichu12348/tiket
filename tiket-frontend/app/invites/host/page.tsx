import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { BeatLoader } from "react-spinners";
import { CalendarDays, MailCheck, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import styles from "./HostInvitePage.module.css";
import { getHostInvitationByToken, acceptHostInvitation } from "@/api/team";
import { getMe } from "@/api/auth";
import type { AuthenticatedUserProfile } from "@/api/auth";
import { getClientToken } from "@/lib/api";
import { getErrorMessage, getErrorStatus } from "@/lib/errors";
import { getImageUrl } from "@/constants/config";
import { useAuth } from "@/hooks/useAuth";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import type { HostInvitationLookup } from "@/types/team";

const routeApi = getRouteApi("/invites/host");

type InvitationLoad =
  | { state: "loading" }
  | { state: "invalid" }
  | { state: "ready"; data: HostInvitationLookup };

const STATUS_MESSAGES: Record<string, { title: string; body: string }> = {
  expired: {
    title: "This invitation has expired",
    body: "Ask the organizer to send you a new invitation.",
  },
  revoked: {
    title: "This invitation was revoked",
    body: "The organizer cancelled it. Ask them to send a new one if this is a mistake.",
  },
  accepted: {
    title: "This invitation was already accepted",
    body: "You are already part of this event's team.",
  },
};

export default function HostInvitePage() {
  const { token } = routeApi.useSearch() as { token: string };
  const navigate = useNavigate();
  const { sendOtp, verifyOtp, logout, isLoading, error, setError } = useAuth();

  const [invitation, setInvitation] = useState<InvitationLoad>({
    state: "loading",
  });
  const [currentUser, setCurrentUser] =
    useState<AuthenticatedUserProfile | null>(null);
  const [isUserResolved, setIsUserResolved] = useState(false);
  const [name, setName] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState("");

  const refreshUser = useCallback(async () => {
    const authToken = await getClientToken();
    setCurrentUser(authToken ? await getMe() : null);
    setIsUserResolved(true);
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    if (!token) {
      setInvitation({ state: "invalid" });
      return;
    }
    let isMounted = true;
    getHostInvitationByToken(token)
      .then((data) => {
        if (isMounted) setInvitation({ state: "ready", data });
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        if (getErrorStatus(err) !== 404) {
          toast.error(getErrorMessage(err) || "Failed to load invitation");
        }
        setInvitation({ state: "invalid" });
      });
    return () => {
      isMounted = false;
    };
  }, [token]);

  const accept = async (): Promise<boolean> => {
    setIsAccepting(true);
    setAcceptError("");
    try {
      const result = await acceptHostInvitation(token);
      toast.success("Invitation accepted");
      navigate({ href: `/edit/${result.eventId}/overview` });
      return true;
    } catch (err: unknown) {
      setAcceptError(getErrorMessage(err) || "Failed to accept invitation");
      return false;
    } finally {
      setIsAccepting(false);
    }
  };

  const handleSendCode = async (
    e: React.FormEvent,
    invitedEmail: string,
    accountExists: boolean,
  ) => {
    e.preventDefault();
    if (!accountExists && !name.trim()) return;
    const result = await sendOtp(
      invitedEmail,
      accountExists ? undefined : name.trim(),
    );
    if (result.success) setOtpSent(true);
  };

  const handleVerify = async (e: React.FormEvent, invitedEmail: string) => {
    e.preventDefault();
    if (otp.length !== 6) return;
    const result = await verifyOtp(invitedEmail, otp);
    if (!result.success) return;
    const accepted = await accept();
    if (!accepted) await refreshUser();
  };

  const handleSwitchAccount = async () => {
    await logout();
    setCurrentUser(null);
    setOtpSent(false);
    setOtp("");
    setError("");
    setAcceptError("");
  };

  if (invitation.state === "loading" || !isUserResolved) {
    return (
      <div className={styles.page}>
        <div className={styles.loader}>
          <BeatLoader size={10} color="var(--color-text-primary)" />
        </div>
      </div>
    );
  }

  if (invitation.state === "invalid") {
    return (
      <div className={styles.page}>
        <div className={styles.card} data-testid="invite-invalid">
          <div className={styles.iconWrap}>
            <ShieldAlert size={20} />
          </div>
          <h1 className={styles.title}>Invitation not found</h1>
          <p className={styles.subtitle}>
            This link is invalid or no longer exists. Check that you copied the
            full link from your email.
          </p>
          <Link to="/" className={styles.secondaryBtn}>
            Go to Tiket
          </Link>
        </div>
      </div>
    );
  }

  const { invitation: invite, accountExists } = invitation.data;
  const statusMessage = STATUS_MESSAGES[invite.status];
  const isMatchingUser =
    currentUser !== null &&
    currentUser.email.toLowerCase() === invite.email.toLowerCase();

  const summary = (
    <div className={styles.summary}>
      {invite.event.coverImage ? (
        <img
          src={getImageUrl(invite.event.coverImage)}
          alt={invite.event.title}
          className={styles.cover}
        />
      ) : (
        <div className={styles.cover} aria-hidden="true" />
      )}
      <div className={styles.summaryText}>
        <span className={styles.eventTitle}>{invite.event.title}</span>
        <span className={styles.eventMeta}>
          <CalendarDays size={14} />
          {new Date(invite.event.startDate).toLocaleDateString(undefined, {
            dateStyle: "medium",
          })}
        </span>
      </div>
    </div>
  );

  const details = (
    <p className={styles.subtitle}>
      {invite.inviterName ? (
        <>
          <strong>{invite.inviterName}</strong> invited you to join{" "}
        </>
      ) : (
        "You have been invited to join "
      )}
      <strong>{invite.event.title}</strong> as{" "}
      <span className={styles.roleBadge}>{invite.role.name}</span>
      {invite.displayTitle ? (
        <>
          {" "}
          (shown as <strong>{invite.displayTitle}</strong>)
        </>
      ) : null}
      .
    </p>
  );

  if (statusMessage) {
    return (
      <div className={styles.page}>
        <div className={styles.card} data-testid={`invite-${invite.status}`}>
          {summary}
          <h1 className={styles.title}>{statusMessage.title}</h1>
          <p className={styles.subtitle}>{statusMessage.body}</p>
          <Link to="/home" className={styles.secondaryBtn}>
            Go to dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.iconWrap}>
          <MailCheck size={20} />
        </div>
        <h1 className={styles.title}>You&apos;re invited to help host</h1>
        {summary}
        {details}

        {isMatchingUser ? (
          <>
            <p className={styles.note}>
              Signed in as <strong>{currentUser.email}</strong>
            </p>
            {acceptError && <p className={styles.error}>*{acceptError}</p>}
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => void accept()}
              disabled={isAccepting}
              data-testid="accept-invitation-btn"
            >
              {isAccepting ? (
                <BeatLoader size={8} color="var(--color-bg-base)" />
              ) : (
                "Accept Invitation"
              )}
            </button>
          </>
        ) : currentUser ? (
          <div data-testid="invite-wrong-account">
            <p className={styles.error}>
              This invitation was sent to <strong>{invite.email}</strong>, but
              you are signed in as <strong>{currentUser.email}</strong>.
            </p>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => void handleSwitchAccount()}
              data-testid="switch-account-btn"
            >
              Sign Out &amp; Switch Account
            </button>
          </div>
        ) : (
          <>
            {(error || acceptError) && (
              <p className={styles.error}>*{error || acceptError}</p>
            )}
            <form
              className={styles.form}
              onSubmit={(e) =>
                otpSent
                  ? void handleVerify(e, invite.email)
                  : void handleSendCode(e, invite.email, accountExists)
              }
            >
              <label htmlFor="invite-email" className={styles.label}>
                Email
              </label>
              <input
                id="invite-email"
                type="email"
                value={invite.email}
                readOnly
                disabled
                className={styles.input}
                data-testid="invite-email-input"
              />
              {!otpSent && !accountExists && (
                <>
                  <label htmlFor="invite-name" className={styles.label}>
                    Full Name
                  </label>
                  <input
                    id="invite-name"
                    type="text"
                    placeholder="John Doe"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    className={styles.input}
                    autoComplete="name"
                    data-testid="invite-name-input"
                  />
                  <p className={styles.note}>
                    We&apos;ll create your account with this email.
                  </p>
                </>
              )}
              {otpSent && (
                <>
                  <label htmlFor="invite-otp" className={styles.label}>
                    6-Digit Code
                  </label>
                  <input
                    id="invite-otp"
                    type="text"
                    inputMode="numeric"
                    placeholder="123456"
                    value={otp}
                    onChange={(e) =>
                      setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    required
                    className={styles.input}
                    autoComplete="one-time-code"
                    data-testid="invite-otp-input"
                  />
                </>
              )}
              <button
                type="submit"
                className={styles.primaryBtn}
                disabled={isLoading || isAccepting}
                data-testid="invite-submit-btn"
              >
                {isLoading || isAccepting ? (
                  <BeatLoader size={8} color="var(--color-bg-base)" />
                ) : otpSent ? (
                  "Verify & Accept"
                ) : (
                  "Send Verification Code"
                )}
              </button>
            </form>
            <div className={styles.divider} />
            <GoogleSignInButton
              redirect={`/invites/host?token=${encodeURIComponent(token)}`}
              onSuccess={() => void refreshUser()}
              onError={(message) => setError(message)}
            />
          </>
        )}
      </div>
    </div>
  );
}
