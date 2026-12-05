export interface EventRole {
  id: string;
  eventId: string;
  name: string;
  permissions: string[];
  createdAt: string;
}

export interface TeamMember {
  id: string;
  eventId: string;
  userId: string;
  roleId: string;
  isPublic: boolean;
  displayTitle: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
  role: {
    id: string;
    name: string;
  };
}

export interface CreateRolePayload {
  name: string;
  permissions: string[];
}

export interface UpdateRolePayload {
  name?: string;
  permissions?: string[];
}

export type HostInvitationStatus =
  | "pending"
  | "accepted"
  | "revoked"
  | "expired";

export interface InviteHostPayload {
  email: string;
  roleId: string;
  isPublic?: boolean;
  displayTitle?: string;
}

export interface UpdateTeamMemberPayload {
  roleId?: string;
  isPublic?: boolean;
  displayTitle?: string | null;
}

export interface HostInvitation {
  id: string;
  eventId: string;
  email: string;
  roleId: string;
  isPublic: boolean;
  displayTitle: string | null;
  status: HostInvitationStatus;
  invitedBy: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
  role: { id: string; name: string };
}

export interface InviteHostResult extends HostInvitation {
  inviteUrl: string;
  emailSent: boolean;
}

export interface HostInvitationLookup {
  invitation: {
    id: string;
    email: string;
    status: HostInvitationStatus;
    expiresAt: string;
    isPublic: boolean;
    displayTitle: string | null;
    inviterName: string | null;
    role: { id: string; name: string };
    event: {
      id: string;
      title: string;
      slug: string;
      coverImage: string | null;
      startDate: string;
    };
  };
  accountExists: boolean;
}

export interface AcceptHostInvitationResult {
  eventId: string;
  roleId: string;
  message: string;
}
