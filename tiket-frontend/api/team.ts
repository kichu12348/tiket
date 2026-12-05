import api from "@/lib/api";
import { API_ENDPOINTS } from "@/constants/config";
import type {
  EventRole,
  TeamMember,
  CreateRolePayload,
  UpdateRolePayload,
  HostInvitation,
  HostInvitationLookup,
  InviteHostPayload,
  InviteHostResult,
  AcceptHostInvitationResult,
  UpdateTeamMemberPayload,
} from "@/types/team";

export const getRoles = async (eventId: string): Promise<EventRole[]> => {
  const response = await api.get(API_ENDPOINTS.TEAM.ROLES_GET(eventId));
  return response.data;
};

export const createRole = async (
  eventId: string,
  payload: CreateRolePayload,
): Promise<EventRole> => {
  const response = await api.post(
    API_ENDPOINTS.TEAM.ROLES_CREATE(eventId),
    payload,
  );
  return response.data;
};

export const updateRole = async (
  eventId: string,
  roleId: string,
  payload: UpdateRolePayload,
): Promise<EventRole> => {
  const response = await api.patch(
    API_ENDPOINTS.TEAM.ROLES_UPDATE(eventId, roleId),
    payload,
  );
  return response.data;
};

export const deleteRole = async (
  eventId: string,
  roleId: string,
): Promise<{ message: string }> => {
  const response = await api.delete(
    API_ENDPOINTS.TEAM.ROLES_DELETE(eventId, roleId),
  );
  return response.data;
};

export const getTeamMembers = async (
  eventId: string,
): Promise<TeamMember[]> => {
  const response = await api.get(API_ENDPOINTS.TEAM.MEMBERS_GET(eventId));
  return response.data;
};

export const inviteHost = async (
  eventId: string,
  payload: InviteHostPayload,
): Promise<InviteHostResult> => {
  const response = await api.post(
    API_ENDPOINTS.TEAM.INVITATIONS_CREATE(eventId),
    payload,
  );
  return response.data;
};

export const getHostInvitations = async (
  eventId: string,
): Promise<HostInvitation[]> => {
  const response = await api.get(API_ENDPOINTS.TEAM.INVITATIONS_GET(eventId));
  return response.data;
};

export const revokeHostInvitation = async (
  eventId: string,
  invitationId: string,
): Promise<{ message: string }> => {
  const response = await api.delete(
    API_ENDPOINTS.TEAM.INVITATION_REVOKE(eventId, invitationId),
  );
  return response.data;
};

export const updateTeamMember = async (
  eventId: string,
  memberId: string,
  payload: UpdateTeamMemberPayload,
): Promise<TeamMember> => {
  const response = await api.patch(
    API_ENDPOINTS.TEAM.MEMBERS_UPDATE(eventId, memberId),
    payload,
  );
  return response.data;
};

export const getHostInvitationByToken = async (
  token: string,
): Promise<HostInvitationLookup> => {
  const response = await api.get(API_ENDPOINTS.TEAM.INVITATION_BY_TOKEN(token));
  return response.data;
};

export const acceptHostInvitation = async (
  token: string,
): Promise<AcceptHostInvitationResult> => {
  const response = await api.post(
    API_ENDPOINTS.TEAM.INVITATION_ACCEPT(token),
  );
  return response.data;
};

export const removeTeamMember = async (
  eventId: string,
  memberId: string,
): Promise<{ message: string }> => {
  const response = await api.delete(
    API_ENDPOINTS.TEAM.MEMBERS_DELETE(eventId, memberId),
  );
  return response.data;
};
