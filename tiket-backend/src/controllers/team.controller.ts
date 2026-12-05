import { verifyEventPermission } from "../utils/permissions";
import { handleControllerError, HttpError } from "../utils/errors";
import type { FastifyRequest, FastifyReply } from "fastify";
import db from "@db";
import { randomBytes, createHash } from "node:crypto";
import {
  events,
  eventHostInvitations,
  eventRoles,
  eventTeamMembers,
  users,
} from "@db/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { deliverMail } from "../services/mail.service";
import { verifyEventOwner } from "@utils";

interface CreateRoleBody {
  name: string;
  permissions: string[];
}

interface InviteHostBody {
  email: string;
  roleId: string;
  isPublic?: boolean;
  displayTitle?: string;
}
interface UpdateMemberBody {
  roleId?: string;
  isPublic?: boolean;
  displayTitle?: string | null;
}

export const createRole = async (
  request: FastifyRequest<{
    Params: { eventId: string };
    Body: CreateRoleBody;
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId } = request.params;

    const isOwner = await verifyEventPermission(
      eventId,
      user.id,
      "manage_team",
    );
    if (!isOwner) {
      return reply
        .status(403)
        .send({ error: "Only the event creator can manage roles." });
    }

    const { name, permissions } = request.body;

    const newRoleList = await db
      .insert(eventRoles)
      .values({
        eventId,
        name,
        permissions: permissions,
      })
      .returning();

    const createdRole = newRoleList[0];
    if (!createdRole) {
      return reply.status(500).send({ error: "Failed to create role." });
    }

    return reply.status(201).send(createdRole);
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const getRoles = async (
  request: FastifyRequest<{ Params: { eventId: string } }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId } = request.params;

    // We restrict roles fetching to the event creator
    const isOwner = await verifyEventPermission(
      eventId,
      user.id,
      "manage_team",
    );
    if (!isOwner) {
      return reply.status(403).send({ error: "Unauthorized." });
    }

    const rolesList = await db
      .select()
      .from(eventRoles)
      .where(eq(eventRoles.eventId, eventId));

    return reply.send(rolesList);
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
type InvitationStatus = "pending" | "accepted" | "revoked" | "expired";

const hashToken = (rawToken: string) =>
  createHash("sha256").update(rawToken).digest("hex");

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const effectiveStatus = (
  status: InvitationStatus,
  expiresAt: Date,
): InvitationStatus =>
  status === "pending" && expiresAt.getTime() < Date.now() ? "expired" : status;

const buildInviteUrl = (rawToken: string) => {
  const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:3000")
    .split(",")[0]!
    .trim()
    .replace(/\/+$/, "");
  return `${frontendUrl}/invites/host?token=${rawToken}`;
};

const buildInviteEmail = (params: {
  eventTitle: string;
  roleName: string;
  inviterName: string;
  inviteUrl: string;
}) => {
  const eventTitle = escapeHtml(params.eventTitle);
  const roleName = escapeHtml(params.roleName);
  const inviterName = escapeHtml(params.inviterName);
  const inviteUrl = escapeHtml(params.inviteUrl);
  return `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;color:#111">
<h2 style="margin:0 0 12px;font-size:20px">You're invited to help host ${eventTitle}</h2>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#444"><strong>${inviterName}</strong> invited you to join <strong>${eventTitle}</strong> as <strong>${roleName}</strong>.</p>
<p style="margin:0 0 28px"><a href="${inviteUrl}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-size:15px;font-weight:600">Accept Invitation</a></p>
<p style="margin:0;font-size:13px;line-height:1.6;color:#777">Sign in or create an account with this email address to accept. This link expires in 7 days. If you weren't expecting this invitation, you can ignore this email.</p>
</div>`;
};

export const inviteHost = async (
  request: FastifyRequest<{ Params: { eventId: string }; Body: InviteHostBody }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId } = request.params;
    const allowed = await verifyEventPermission(eventId, user.id, "manage_team");
    if (!allowed) {
      return reply
        .status(403)
        .send({ error: "You do not have permission to invite members." });
    }
    const body = request.body;
    const email = body.email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email)) {
      return reply.status(400).send({ error: "Enter a valid email address." });
    }
    const displayTitle = body.displayTitle?.trim() || null;

    const [event] = await db
      .select({
        id: events.id,
        title: events.title,
        organizationId: events.organizationId,
      })
      .from(events)
      .where(eq(events.id, eventId));
    if (!event) return reply.status(404).send({ error: "Event not found." });

    const [role] = await db
      .select({ id: eventRoles.id, name: eventRoles.name })
      .from(eventRoles)
      .where(and(eq(eventRoles.id, body.roleId), eq(eventRoles.eventId, eventId)));
    if (!role) {
      return reply.status(404).send({ error: "Role not found for this event." });
    }

    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`);
    if (existingUser) {
      if (existingUser.id === event.organizationId) {
        return reply
          .status(400)
          .send({ error: "The event creator is already a host." });
      }
      const [existingMember] = await db
        .select({ id: eventTeamMembers.id })
        .from(eventTeamMembers)
        .where(
          and(
            eq(eventTeamMembers.eventId, eventId),
            eq(eventTeamMembers.userId, existingUser.id),
          ),
        );
      if (existingMember) {
        return reply
          .status(400)
          .send({ error: "User is already a team member." });
      }
    }

    const rawToken = randomBytes(32).toString("hex");
    const invitation = await db.transaction(async (tx) => {
      await tx
        .update(eventHostInvitations)
        .set({ status: "revoked" })
        .where(
          and(
            eq(eventHostInvitations.eventId, eventId),
            eq(eventHostInvitations.email, email),
            eq(eventHostInvitations.status, "pending"),
          ),
        );
      const [created] = await tx
        .insert(eventHostInvitations)
        .values({
          eventId,
          email,
          roleId: role.id,
          isPublic: body.isPublic ?? true,
          displayTitle,
          tokenHash: hashToken(rawToken),
          invitedBy: user.id,
          expiresAt: new Date(Date.now() + INVITE_TTL_MS),
        })
        .returning();
      return created;
    });
    if (!invitation) {
      return reply.status(500).send({ error: "Failed to create invitation." });
    }

    const inviteUrl = buildInviteUrl(rawToken);
    const [inviter] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, user.id));
    let emailSent = true;
    try {
      await deliverMail(
        {
          recipientEmail: email,
          subject: `You're invited to host ${event.title}`,
          body: buildInviteEmail({
            eventTitle: event.title,
            roleName: role.name,
            inviterName: inviter?.name ?? "An organizer",
            inviteUrl,
          }),
        },
        eventId,
      );
    } catch (mailError) {
      emailSent = false;
      request.log.error(mailError);
    }

    return reply
      .status(201)
      .send({ ...invitation, role, inviteUrl, emailSent });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const getHostInvitations = async (
  request: FastifyRequest<{ Params: { eventId: string } }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId } = request.params;
    const allowed = await verifyEventPermission(eventId, user.id, "manage_team");
    if (!allowed) return reply.status(403).send({ error: "Unauthorized." });

    const rows = await db
      .select({
        id: eventHostInvitations.id,
        eventId: eventHostInvitations.eventId,
        email: eventHostInvitations.email,
        roleId: eventHostInvitations.roleId,
        isPublic: eventHostInvitations.isPublic,
        displayTitle: eventHostInvitations.displayTitle,
        status: eventHostInvitations.status,
        invitedBy: eventHostInvitations.invitedBy,
        expiresAt: eventHostInvitations.expiresAt,
        acceptedAt: eventHostInvitations.acceptedAt,
        createdAt: eventHostInvitations.createdAt,
        role: { id: eventRoles.id, name: eventRoles.name },
      })
      .from(eventHostInvitations)
      .innerJoin(eventRoles, eq(eventHostInvitations.roleId, eventRoles.id))
      .where(eq(eventHostInvitations.eventId, eventId))
      .orderBy(desc(eventHostInvitations.createdAt))
      .limit(100);

    return reply.send(
      rows.map((row) => ({
        ...row,
        status: effectiveStatus(row.status, row.expiresAt),
      })),
    );
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const revokeHostInvitation = async (
  request: FastifyRequest<{
    Params: { eventId: string; invitationId: string };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId, invitationId } = request.params;
    const allowed = await verifyEventPermission(eventId, user.id, "manage_team");
    if (!allowed) return reply.status(403).send({ error: "Unauthorized." });

    const [revoked] = await db
      .update(eventHostInvitations)
      .set({ status: "revoked" })
      .where(
        and(
          eq(eventHostInvitations.id, invitationId),
          eq(eventHostInvitations.eventId, eventId),
          eq(eventHostInvitations.status, "pending"),
        ),
      )
      .returning({ id: eventHostInvitations.id });
    if (!revoked) {
      return reply.status(404).send({ error: "Pending invitation not found." });
    }
    return reply.send({ message: "Invitation revoked." });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const updateTeamMember = async (
  request: FastifyRequest<{
    Params: { eventId: string; memberId: string };
    Body: UpdateMemberBody;
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId, memberId } = request.params;
    const allowed = await verifyEventPermission(eventId, user.id, "manage_team");
    if (!allowed) return reply.status(403).send({ error: "Unauthorized." });

    const { roleId, isPublic, displayTitle } = request.body;
    const payload: Partial<typeof eventTeamMembers.$inferInsert> = {};
    if (isPublic !== undefined) payload.isPublic = isPublic;
    if (displayTitle !== undefined) {
      payload.displayTitle = displayTitle?.trim() || null;
    }
    if (roleId !== undefined) {
      const [role] = await db
        .select({ id: eventRoles.id })
        .from(eventRoles)
        .where(and(eq(eventRoles.id, roleId), eq(eventRoles.eventId, eventId)));
      if (!role) {
        return reply
          .status(404)
          .send({ error: "Role not found for this event." });
      }
      payload.roleId = roleId;
    }

    const [updated] = await db
      .update(eventTeamMembers)
      .set(payload)
      .where(
        and(
          eq(eventTeamMembers.id, memberId),
          eq(eventTeamMembers.eventId, eventId),
        ),
      )
      .returning();
    if (!updated) {
      return reply.status(404).send({ error: "Team member not found." });
    }
    return reply.send(updated);
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const getHostInvitationByToken = async (
  request: FastifyRequest<{ Params: { token: string } }>,
  reply: FastifyReply,
) => {
  try {
    const [row] = await db
      .select({
        id: eventHostInvitations.id,
        email: eventHostInvitations.email,
        status: eventHostInvitations.status,
        expiresAt: eventHostInvitations.expiresAt,
        isPublic: eventHostInvitations.isPublic,
        displayTitle: eventHostInvitations.displayTitle,
        role: { id: eventRoles.id, name: eventRoles.name },
        event: {
          id: events.id,
          title: events.title,
          slug: events.slug,
          coverImage: events.coverImage,
          startDate: events.startDate,
        },
        inviterName: users.name,
      })
      .from(eventHostInvitations)
      .innerJoin(events, eq(eventHostInvitations.eventId, events.id))
      .innerJoin(eventRoles, eq(eventHostInvitations.roleId, eventRoles.id))
      .leftJoin(users, eq(eventHostInvitations.invitedBy, users.id))
      .where(eq(eventHostInvitations.tokenHash, hashToken(request.params.token)));
    if (!row) return reply.status(404).send({ error: "Invitation not found." });

    const [account] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${row.email.toLowerCase()}`);

    return reply.send({
      invitation: {
        ...row,
        status: effectiveStatus(row.status, row.expiresAt),
      },
      accountExists: Boolean(account),
    });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const acceptHostInvitation = async (
  request: FastifyRequest<{ Params: { token: string } }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const authUser = request.user as { id: string };
    const tokenHash = hashToken(request.params.token);

    const [invitation] = await db
      .select()
      .from(eventHostInvitations)
      .where(eq(eventHostInvitations.tokenHash, tokenHash));
    if (!invitation) {
      return reply.status(404).send({ error: "Invitation not found." });
    }
    const status = effectiveStatus(invitation.status, invitation.expiresAt);
    if (status === "expired") {
      return reply.status(410).send({ error: "This invitation has expired." });
    }
    if (status !== "pending") {
      return reply
        .status(400)
        .send({ error: `This invitation is no longer valid (${status}).` });
    }

    const [account] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, authUser.id));
    if (!account) return reply.status(401).send({ error: "Unauthorized" });
    if (account.email.toLowerCase() !== invitation.email.toLowerCase()) {
      return reply.status(403).send({
        error: `This invitation was sent to ${invitation.email}. Sign in with that email to accept it.`,
      });
    }

    await db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(eventHostInvitations)
        .set({ status: "accepted", acceptedAt: new Date() })
        .where(
          and(
            eq(eventHostInvitations.id, invitation.id),
            eq(eventHostInvitations.status, "pending"),
          ),
        )
        .returning({ id: eventHostInvitations.id });
      if (!claimed) {
        throw new HttpError(400, "This invitation is no longer valid.");
      }
      const [existing] = await tx
        .select({ id: eventTeamMembers.id })
        .from(eventTeamMembers)
        .where(
          and(
            eq(eventTeamMembers.eventId, invitation.eventId),
            eq(eventTeamMembers.userId, account.id),
          ),
        );
      if (!existing) {
        await tx.insert(eventTeamMembers).values({
          eventId: invitation.eventId,
          userId: account.id,
          roleId: invitation.roleId,
          isPublic: invitation.isPublic,
          displayTitle: invitation.displayTitle,
        });
      }
    });

    return reply.send({
      eventId: invitation.eventId,
      roleId: invitation.roleId,
      message: "Invitation accepted.",
    });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const getTeamMembers = async (
  request: FastifyRequest<{ Params: { eventId: string } }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId } = request.params;

    const isOwner = await verifyEventPermission(
      eventId,
      user.id,
      "manage_team",
    );
    if (!isOwner) {
      return reply.status(403).send({ error: "Unauthorized." });
    }

    // Highly optimized relational join utilizing Drizzle Postgres mapping rules
    const membersList = await db
      .select({
        id: eventTeamMembers.id,
        eventId: eventTeamMembers.eventId,
        userId: eventTeamMembers.userId,
        roleId: eventTeamMembers.roleId,
        isPublic: eventTeamMembers.isPublic,
        displayTitle: eventTeamMembers.displayTitle,
        createdAt: eventTeamMembers.createdAt,
        user: {
          id: users.id,
          name: users.name,
          email: users.email,
        },
        role: {
          id: eventRoles.id,
          name: eventRoles.name,
        },
      })
      .from(eventTeamMembers)
      .innerJoin(users, eq(eventTeamMembers.userId, users.id))
      .innerJoin(eventRoles, eq(eventTeamMembers.roleId, eventRoles.id))
      .where(eq(eventTeamMembers.eventId, eventId));

    return reply.send(membersList);
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const updateRole = async (
  request: FastifyRequest<{
    Params: { eventId: string; roleId: string };
    Body: { name?: string; permissions?: string[] };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId, roleId } = request.params;
    const body = request.body;

    const isOwner = await verifyEventPermission(
      eventId,
      user.id,
      "manage_team",
    );
    if (!isOwner) {
      return reply.status(403).send({ error: "Unauthorized." });
    }

    const payload: Partial<typeof eventRoles.$inferInsert> = {};
    if (body.name !== undefined) payload.name = body.name;
    if (body.permissions !== undefined) payload.permissions = body.permissions;

    const updatedRoleList = await db
      .update(eventRoles)
      .set(payload)
      .where(and(eq(eventRoles.id, roleId), eq(eventRoles.eventId, eventId)))
      .returning();

    const updatedRole = updatedRoleList[0];
    if (!updatedRole) {
      return reply.status(404).send({ error: "Role not found." });
    }

    return reply.send(updatedRole);
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const deleteRole = async (
  request: FastifyRequest<{
    Params: { eventId: string; roleId: string };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId, roleId } = request.params;

    const isOwner = await verifyEventPermission(
      eventId,
      user.id,
      "manage_team",
    );
    if (!isOwner) {
      return reply.status(403).send({ error: "Unauthorized." });
    }

    // Check if role is in use
    const membersWithRole = await db
      .select()
      .from(eventTeamMembers)
      .where(eq(eventTeamMembers.roleId, roleId));

    if (membersWithRole.length > 0) {
      return reply
        .status(400)
        .send({ error: "Cannot delete a role that is assigned to members." });
    }

    const deletedRoleList = await db
      .delete(eventRoles)
      .where(and(eq(eventRoles.id, roleId), eq(eventRoles.eventId, eventId)))
      .returning();

    if (deletedRoleList.length === 0) {
      return reply.status(404).send({ error: "Role not found." });
    }

    return reply.send({ message: "Role deleted successfully." });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const removeTeamMember = async (
  request: FastifyRequest<{
    Params: { eventId: string; memberId: string };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId, memberId } = request.params;

    const isOwner = await verifyEventPermission(
      eventId,
      user.id,
      "manage_team",
    );
    if (!isOwner) {
      return reply.status(403).send({ error: "Unauthorized." });
    }

    const deletedMemberList = await db
      .delete(eventTeamMembers)
      .where(
        and(
          eq(eventTeamMembers.id, memberId),
          eq(eventTeamMembers.eventId, eventId),
        ),
      )
      .returning();

    if (deletedMemberList.length === 0) {
      return reply.status(404).send({ error: "Team member not found." });
    }

    return reply.send({ message: "Team member removed successfully." });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};
