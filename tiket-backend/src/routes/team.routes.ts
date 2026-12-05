import type { FastifyInstance } from "fastify";
import {
  createRole,
  getRoles,
  inviteHost,
  getHostInvitations,
  revokeHostInvitation,
  updateTeamMember,
  getHostInvitationByToken,
  acceptHostInvitation,
  getTeamMembers,
  updateRole,
  deleteRole,
  removeTeamMember,
} from "@controllers/team";
import {
  createRoleSchema,
  getRolesSchema,
  inviteHostSchema,
  getHostInvitationsSchema,
  revokeHostInvitationSchema,
  updateMemberSchema,
  getHostInvitationByTokenSchema,
  acceptHostInvitationSchema,
  getMembersSchema,
  updateRoleSchema,
  deleteRoleSchema,
  removeMemberSchema,
} from "@schemas/team";

export default async function teamRoutes(fastify: FastifyInstance) {
  fastify.post("/:eventId/roles", createRoleSchema, createRole);
  fastify.get("/:eventId/roles", getRolesSchema, getRoles);
  fastify.patch("/:eventId/roles/:roleId", updateRoleSchema, updateRole);
  fastify.delete("/:eventId/roles/:roleId", deleteRoleSchema, deleteRole);

  fastify.post("/:eventId/invitations", inviteHostSchema, inviteHost);
  fastify.get("/:eventId/invitations", getHostInvitationsSchema, getHostInvitations);
  fastify.delete(
    "/:eventId/invitations/:invitationId",
    revokeHostInvitationSchema,
    revokeHostInvitation,
  );
  fastify.get(
    "/invitations/:token",
    getHostInvitationByTokenSchema,
    getHostInvitationByToken,
  );
  fastify.post(
    "/invitations/:token/accept",
    acceptHostInvitationSchema,
    acceptHostInvitation,
  );
  fastify.patch("/:eventId/members/:memberId", updateMemberSchema, updateTeamMember);
  fastify.get("/:eventId/members", getMembersSchema, getTeamMembers);
  fastify.delete(
    "/:eventId/members/:memberId",
    removeMemberSchema,
    removeTeamMember,
  );
}
