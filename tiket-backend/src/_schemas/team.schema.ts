const roleResponseObj = {
  type: "object",
  properties: {
    id: { type: "string" },
    eventId: { type: "string" },
    name: { type: "string" },
    permissions: {
      type: "array",
      items: {
        type: "string",
        enum: [
          "manage_tickets",
          "manage_forms",
          "view_guests",
          "manage_guests",
          "scan_tickets",
          "manage_settings",
          "view_analytics",
          "manage_team",
          "view_payments",
          "manage_refunds",
          "manage_emails",
        ],
      },
    },
    createdAt: { type: "string", format: "date-time" },
  },
};

const memberResponseObj = {
  type: "object",
  properties: {
    id: { type: "string" },
    eventId: { type: "string" },
    userId: { type: "string" },
    roleId: { type: "string" },
    isPublic: { type: "boolean" },
    displayTitle: { type: ["string", "null"] },
    createdAt: { type: "string", format: "date-time" },
  },
};

const invitationStatusEnum = ["pending", "accepted", "revoked", "expired"];

const invitationResponseObj = {
  type: "object",
  properties: {
    id: { type: "string" },
    eventId: { type: "string" },
    email: { type: "string" },
    roleId: { type: "string" },
    isPublic: { type: "boolean" },
    displayTitle: { type: ["string", "null"] },
    status: { type: "string", enum: invitationStatusEnum },
    invitedBy: { type: ["string", "null"] },
    expiresAt: { type: "string", format: "date-time" },
    acceptedAt: { type: ["string", "null"], format: "date-time" },
    createdAt: { type: "string", format: "date-time" },
    role: {
      type: "object",
      properties: { id: { type: "string" }, name: { type: "string" } },
    },
  },
};

const errorResponseSchema = {
  type: "object",
  properties: { error: { type: "string" } },
};

export const createRoleSchema = {
  schema: {
    params: {
      type: "object",
      required: ["eventId"],
      properties: { eventId: { type: "string" } },
    },
    body: {
      type: "object",
      required: ["name", "permissions"],
      properties: {
        name: { type: "string", minLength: 2 },
        permissions: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "manage_tickets",
              "manage_forms",
              "view_guests",
              "manage_guests",
              "scan_tickets",
              "manage_settings",
              "view_analytics",
              "manage_team",
              "view_payments",
              "manage_refunds",
              "manage_emails",
            ],
          },
        },
      },
    },
    response: {
      201: roleResponseObj,
      400: errorResponseSchema,
      401: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const getRolesSchema = {
  schema: {
    params: {
      type: "object",
      required: ["eventId"],
      properties: { eventId: { type: "string" } },
    },
    response: {
      200: {
        type: "array",
        items: roleResponseObj,
      },
      401: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const inviteHostSchema = {
  schema: {
    params: {
      type: "object",
      required: ["eventId"],
      properties: { eventId: { type: "string" } },
    },
    body: {
      type: "object",
      required: ["email", "roleId"],
      additionalProperties: false,
      properties: {
        email: { type: "string", minLength: 3, maxLength: 255 },
        roleId: { type: "string" },
        isPublic: { type: "boolean" },
        displayTitle: { type: "string", maxLength: 100 },
      },
    },
    response: {
      201: {
        type: "object",
        properties: {
          ...invitationResponseObj.properties,
          inviteUrl: { type: "string" },
          emailSent: { type: "boolean" },
        },
      },
      400: errorResponseSchema,
      401: errorResponseSchema,
      403: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};
export const getHostInvitationsSchema = {
  schema: {
    params: {
      type: "object",
      required: ["eventId"],
      properties: { eventId: { type: "string" } },
    },
    response: {
      200: { type: "array", items: invitationResponseObj },
      401: errorResponseSchema,
      403: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};
export const revokeHostInvitationSchema = {
  schema: {
    params: {
      type: "object",
      required: ["eventId", "invitationId"],
      properties: {
        eventId: { type: "string" },
        invitationId: { type: "string" },
      },
    },
    response: {
      200: { type: "object", properties: { message: { type: "string" } } },
      400: errorResponseSchema,
      401: errorResponseSchema,
      403: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};
export const updateMemberSchema = {
  schema: {
    params: {
      type: "object",
      required: ["eventId", "memberId"],
      properties: { eventId: { type: "string" }, memberId: { type: "string" } },
    },
    body: {
      type: "object",
      additionalProperties: false,
      minProperties: 1,
      properties: {
        roleId: { type: "string" },
        isPublic: { type: "boolean" },
        displayTitle: { type: ["string", "null"], maxLength: 100 },
      },
    },
    response: {
      200: memberResponseObj,
      400: errorResponseSchema,
      401: errorResponseSchema,
      403: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};
export const getHostInvitationByTokenSchema = {
  schema: {
    params: {
      type: "object",
      required: ["token"],
      properties: { token: { type: "string", minLength: 16, maxLength: 128 } },
    },
    response: {
      200: {
        type: "object",
        properties: {
          accountExists: { type: "boolean" },
          invitation: {
            type: "object",
            properties: {
              id: { type: "string" },
              email: { type: "string" },
              status: { type: "string", enum: invitationStatusEnum },
              expiresAt: { type: "string", format: "date-time" },
              isPublic: { type: "boolean" },
              displayTitle: { type: ["string", "null"] },
              inviterName: { type: ["string", "null"] },
              role: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  name: { type: "string" },
                },
              },
              event: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  title: { type: "string" },
                  slug: { type: "string" },
                  coverImage: { type: ["string", "null"] },
                  startDate: { type: "string", format: "date-time" },
                },
              },
            },
          },
        },
      },
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};
export const acceptHostInvitationSchema = {
  schema: {
    params: {
      type: "object",
      required: ["token"],
      properties: { token: { type: "string", minLength: 16, maxLength: 128 } },
    },
    response: {
      200: {
        type: "object",
        properties: {
          eventId: { type: "string" },
          roleId: { type: "string" },
          message: { type: "string" },
        },
      },
      400: errorResponseSchema,
      401: errorResponseSchema,
      403: errorResponseSchema,
      404: errorResponseSchema,
      410: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const getMembersSchema = {
  schema: {
    params: {
      type: "object",
      required: ["eventId"],
      properties: { eventId: { type: "string" } },
    },
    response: {
      200: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            eventId: { type: "string" },
            userId: { type: "string" },
            roleId: { type: "string" },
            isPublic: { type: "boolean" },
            displayTitle: { type: ["string", "null"] },
            createdAt: { type: "string", format: "date-time" },
            user: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                email: { type: "string" },
              },
            },
            role: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
              },
            },
          },
        },
      },
      401: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const updateRoleSchema = {
  schema: {
    params: {
      type: "object",
      required: ["eventId", "roleId"],
      properties: { eventId: { type: "string" }, roleId: { type: "string" } },
    },
    body: {
      type: "object",
      properties: {
        name: { type: "string", minLength: 2 },
        permissions: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "manage_tickets",
              "manage_forms",
              "view_guests",
              "manage_guests",
              "scan_tickets",
              "manage_settings",
              "view_analytics",
              "manage_team",
              "view_payments",
              "manage_refunds",
              "manage_emails",
            ],
          },
        },
      },
      minProperties: 1,
    },
    response: {
      200: roleResponseObj,
      400: errorResponseSchema,
      401: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const deleteRoleSchema = {
  schema: {
    params: {
      type: "object",
      required: ["eventId", "roleId"],
      properties: { eventId: { type: "string" }, roleId: { type: "string" } },
    },
    response: {
      200: {
        type: "object",
        properties: { message: { type: "string" } },
      },
      400: errorResponseSchema,
      401: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const removeMemberSchema = {
  schema: {
    params: {
      type: "object",
      required: ["eventId", "memberId"],
      properties: { eventId: { type: "string" }, memberId: { type: "string" } },
    },
    response: {
      200: {
        type: "object",
        properties: { message: { type: "string" } },
      },
      401: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};
