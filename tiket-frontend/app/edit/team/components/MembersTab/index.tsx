import { getErrorMessage } from "@/lib/errors";
import { useState, useEffect, useCallback } from "react";
import {
  getTeamMembers,
  getRoles,
  getHostInvitations,
  inviteHost,
  revokeHostInvitation,
  updateTeamMember,
  removeTeamMember,
} from "@/api/team";
import type { TeamMember, EventRole, HostInvitation } from "@/types/team";
import { toast } from "sonner";
import { Plus, Trash2, Users, Link2, X } from "lucide-react";
import styles from "./MembersTab.module.css";
import { confirm } from "@/components/ConfirmModal";
import InviteModal from "./components/InviteModal";
import type { InviteFormValues } from "./components/InviteModal";
import { Switch } from "@/components/ui/switch";

const formatExpiry = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

export default function MembersTab({ eventId }: { eventId: string }) {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [roles, setRoles] = useState<EventRole[]>([]);
  const [invitations, setInvitations] = useState<HostInvitation[]>([]);
  const [inviteUrls, setInviteUrls] = useState<Record<string, string>>({});
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = useCallback(async () => {
    return Promise.all([
      getTeamMembers(eventId),
      getRoles(eventId),
      getHostInvitations(eventId),
    ])
      .then(([membersData, rolesData, invitationsData]) => {
        setMembers(membersData);
        setRoles(rolesData);
        setInvitations(invitationsData);
      })
      .catch((error: unknown) => {
        console.error(error);
        toast.error("Failed to load team data");
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [eventId]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Invite link copied");
    } catch {
      toast.error("Could not copy the link");
    }
  };

  const sendInvitation = async (payload: {
    email: string;
    roleId: string;
    isPublic: boolean;
    displayTitle?: string;
  }) => {
    const result = await inviteHost(eventId, payload);
    setInviteUrls((previous) => ({
      ...previous,
      [result.id]: result.inviteUrl,
    }));
    return result;
  };

  const handleInvite = async (values: InviteFormValues) => {
    try {
      const result = await sendInvitation(values);
      if (result.emailSent) {
        toast.success(`Invitation sent to ${result.email}`);
      } else {
        toast.warning(
          "Invitation created, but the email could not be sent. Copy the link instead.",
        );
      }
      setIsModalOpen(false);
      void fetchData();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error) || "Failed to invite member");
    }
  };

  const handleTogglePublic = async (member: TeamMember, checked: boolean) => {
    setMembers((previous) =>
      previous.map((item) =>
        item.id === member.id ? { ...item, isPublic: checked } : item,
      ),
    );
    try {
      await updateTeamMember(eventId, member.id, { isPublic: checked });
      toast.success(
        checked
          ? `${member.user.name} is now shown on the event page`
          : `${member.user.name} is now hidden from the event page`,
      );
    } catch (error: unknown) {
      setMembers((previous) =>
        previous.map((item) =>
          item.id === member.id ? { ...item, isPublic: !checked } : item,
        ),
      );
      toast.error(getErrorMessage(error) || "Failed to update member");
    }
  };

  const handleRevoke = async (invitation: HostInvitation) => {
    try {
      await revokeHostInvitation(eventId, invitation.id);
      toast.success("Invitation revoked");
      void fetchData();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error) || "Failed to revoke invitation");
    }
  };

  // The raw token is never stored, so a link can only be copied right after it
  // was issued. For older invitations a fresh link is issued (which revokes the
  // previous one) and copied.
  const handleCopyLink = async (invitation: HostInvitation) => {
    const existing = inviteUrls[invitation.id];
    if (existing) {
      await copyLink(existing);
      return;
    }
    try {
      const result = await sendInvitation({
        email: invitation.email,
        roleId: invitation.roleId,
        isPublic: invitation.isPublic,
        displayTitle: invitation.displayTitle ?? undefined,
      });
      await copyLink(result.inviteUrl);
      void fetchData();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error) || "Failed to create invite link");
    }
  };

  const handleRemove = async (memberId: string) => {
    await confirm(
      "Are you sure you want to remove this member from the event?",
      {
        confirmText: "Remove Member",
        cancelText: "Cancel",
        danger: true,
        onConfirm: async () => {
          try {
            await removeTeamMember(eventId, memberId);
            toast.success("Member removed");
            void fetchData();
          } catch {
            toast.error("Failed to remove member");
          }
        },
      },
    );
  };

  if (isLoading) {
    return (
      <div style={{ color: "var(--text-secondary)" }}>
        Loading team members...
      </div>
    );
  }

  const pendingInvitations = invitations.filter(
    (invitation) => invitation.status === "pending",
  );

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h3 className={styles.sectionTitle}>Event Staff & Collaborators</h3>
        <button
          className={styles.primaryBtn}
          onClick={() => setIsModalOpen(true)}
          data-testid="invite-member-btn"
        >
          <Plus size={18} /> Invite Member
        </button>
      </div>
      <div className={styles.card}>
        <div className={styles.list}>
          {members.length === 0 ? (
            <div className={styles.emptyState}>
              <div className={styles.emptyIconWrapper}>
                <Users size={32} strokeWidth={1.5} />
              </div>
              <p className={styles.emptyTitle}>No team members yet</p>
              <p className={styles.emptyDesc}>
                Invite someone to help manage your event!
              </p>
            </div>
          ) : (
            members.map((member) => (
              <div key={member.id} className={styles.item}>
                <div className={styles.userInfo}>
                  <span className={styles.userName}>{member.user.name}</span>
                  <span className={styles.userEmail}>{member.user.email}</span>
                  {member.displayTitle && (
                    <span className={styles.displayTitle}>
                      {member.displayTitle}
                    </span>
                  )}
                </div>
                <div className={styles.memberControls}>
                  <span className={styles.roleBadge}>{member.role.name}</span>
                  <label className={styles.publicToggle}>
                    <span>Show on Event Page</span>
                    <Switch
                      checked={member.isPublic}
                      onCheckedChange={(checked) =>
                        void handleTogglePublic(member, checked)
                      }
                      aria-label={`Show ${member.user.name} on event page`}
                      data-testid={`member-public-switch-${member.id}`}
                    />
                  </label>
                  <div className={styles.actions}>
                    <button
                      className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                      onClick={() => handleRemove(member.id)}
                      title="Remove Member"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {pendingInvitations.length > 0 && (
        <div className={styles.card} data-testid="pending-invitations">
          <h3 className={styles.sectionTitle}>Pending Invitations</h3>
          <div className={styles.list}>
            {pendingInvitations.map((invitation) => (
              <div
                key={invitation.id}
                className={styles.item}
                data-testid={`pending-invitation-${invitation.id}`}
              >
                <div className={styles.userInfo}>
                  <span className={styles.userName}>{invitation.email}</span>
                  <span className={styles.userEmail}>
                    Expires {formatExpiry(invitation.expiresAt)}
                  </span>
                </div>
                <div className={styles.memberControls}>
                  <span className={styles.roleBadge}>
                    {invitation.role.name}
                  </span>
                  {invitation.isPublic && (
                    <span className={styles.publicBadge}>Public Host</span>
                  )}
                  <div className={styles.actions}>
                    <button
                      className={styles.iconBtn}
                      onClick={() => void handleCopyLink(invitation)}
                      title="Copy invite link"
                      aria-label={`Copy invite link for ${invitation.email}`}
                      data-testid={`copy-invitation-${invitation.id}`}
                    >
                      <Link2 size={16} />
                    </button>
                    <button
                      className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                      onClick={() => void handleRevoke(invitation)}
                      title="Revoke invitation"
                      aria-label={`Revoke invitation for ${invitation.email}`}
                      data-testid={`revoke-invitation-${invitation.id}`}
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <InviteModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        roles={roles}
        onSubmit={handleInvite}
      />
    </div>
  );
}
