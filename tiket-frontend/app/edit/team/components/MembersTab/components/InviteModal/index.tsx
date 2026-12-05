import { useRef, useState } from "react";
import { Mail } from "lucide-react";
import Modal from "@/components/Modal";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import type { EventRole } from "@/types/team";
import { summarizeRolePermissions } from "../../../../functions/permissions";
import styles from "./InviteModal.module.css";

export interface InviteFormValues {
  email: string;
  roleId: string;
  isPublic: boolean;
  displayTitle?: string;
}

interface InviteModalProps {
  isOpen: boolean;
  onClose: () => void;
  roles: EventRole[];
  onSubmit: (values: InviteFormValues) => Promise<void>;
}

function InviteModalContent({
  isOpen,
  onClose,
  roles,
  onSubmit,
}: InviteModalProps) {
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState(roles[0]?.id ?? "");
  const [displayTitle, setDisplayTitle] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inFlight = useRef(false);

  const canSubmit = email.trim().length > 0 && roleId !== "" && !isSubmitting;

  const handleSubmit = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (!canSubmit || inFlight.current) return;
    inFlight.current = true;
    setIsSubmitting(true);
    try {
      await onSubmit({
        email: email.trim(),
        roleId,
        isPublic,
        displayTitle: displayTitle.trim() || undefined,
      });
    } finally {
      inFlight.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Invite Team Member"
      width={500}
      className={styles.shell}
      headerClassName={styles.header}
      withoutPadding
    >
      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={`${styles.body} scrollbar`}>
          <p className={styles.intro}>
            We will email them a link to join this event. They can sign in or
            create an account with the same address.
          </p>

          <div className={styles.field}>
            <label htmlFor="invite-email" className={styles.label}>
              Email address
            </label>
            <div className={styles.inputWithIcon}>
              <Mail size={16} className={styles.inputIcon} />
              <input
                id="invite-email"
                type="email"
                className={styles.input}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teammate@example.com"
                autoFocus
                data-testid="member-email-input"
              />
            </div>
          </div>

          <div className={styles.field}>
            <span className={styles.label} id="invite-role-label">
              Role
            </span>
            {roles.length === 0 ? (
              <p className={styles.warning}>
                You need to create a role before inviting someone.
              </p>
            ) : (
              <RadioGroup
                value={roleId}
                onValueChange={setRoleId}
                aria-labelledby="invite-role-label"
                className={`${styles.roleList} scrollbar`}
              >
                {roles.map((role) => (
                  <label
                    key={role.id}
                    htmlFor={`invite-role-${role.id}`}
                    className={`${styles.roleOption} ${
                      roleId === role.id ? styles.roleOptionActive : ""
                    }`}
                  >
                    <span className={styles.optionText}>
                      <span className={styles.optionTitle}>{role.name}</span>
                      <span className={styles.optionDesc}>
                        {summarizeRolePermissions(role)}
                      </span>
                    </span>
                    <RadioGroupItem
                      id={`invite-role-${role.id}`}
                      value={role.id}
                      data-testid={`invite-role-${role.id}`}
                    />
                  </label>
                ))}
              </RadioGroup>
            )}
          </div>

          <div className={styles.field}>
            <label htmlFor="invite-display-title" className={styles.label}>
              Display title (optional)
            </label>
            <input
              id="invite-display-title"
              type="text"
              className={styles.input}
              value={displayTitle}
              onChange={(e) => setDisplayTitle(e.target.value)}
              placeholder="e.g. Co-organizer"
              maxLength={100}
              data-testid="member-display-title-input"
            />
          </div>

          <label htmlFor="invite-public-switch" className={styles.switchRow}>
            <span className={styles.optionText}>
              <span className={styles.optionTitle}>Show on event page</span>
              <span className={styles.optionDesc}>
                List them as a host to everyone who views the event.
              </span>
            </span>
            <Switch
              id="invite-public-switch"
              checked={isPublic}
              onCheckedChange={setIsPublic}
              data-testid="invite-public-switch"
            />
          </label>
        </div>

        <div className={styles.footer}>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={styles.primaryBtn}
            disabled={!canSubmit}
            data-testid="member-submit-btn"
          >
            {isSubmitting ? "Sending..." : "Send Invite"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function InviteModal(props: InviteModalProps) {
  return props.isOpen ? <InviteModalContent {...props} /> : null;
}
