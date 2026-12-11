const socialLinkProperties = {
  website: { type: ["string", "null"], maxLength: 300 },
  instagram: { type: ["string", "null"], maxLength: 300 },
  twitter: { type: ["string", "null"], maxLength: 300 },
  linkedin: { type: ["string", "null"], maxLength: 300 },
  youtube: { type: ["string", "null"], maxLength: 300 },
  community: { type: ["string", "null"], maxLength: 300 },
};

export const socialLinksSchema = {
  type: "object",
  additionalProperties: false,
  properties: socialLinkProperties,
};

export const userResponseSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    email: { type: "string" },
    avatarUrl: { type: ["string", "null"] },
    slug: { type: "string" },
    socialLinks: socialLinksSchema,
    googleLinked: { type: "boolean" },
    hasPassword: { type: "boolean" },
    type: { type: "string" },
    description: { type: ["string", "null"] },
    isVerified: { type: "boolean" },
    createdAt: { type: "string", format: "date-time" },
  },
};

export const errorResponseSchema = {
  type: "object",
  properties: {
    error: { type: "string" },
  },
};

export const passwordAuthSchema = {
  schema: {
    body: {
      type: "object",
      required: ["email", "password"],
      properties: {
        email: { type: "string", format: "email" },
        password: { type: "string", minLength: 6 },
        name: { type: "string", minLength: 2 },
      },
    },
    response: {
      200: {
        type: "object",
        properties: {
          message: { type: "string" },
          token: { type: "string" },
          user: userResponseSchema,
        },
      },
      400: errorResponseSchema,
      401: errorResponseSchema,
      404: {
        type: "object",
        properties: {
          error: { type: "string" },
          needsName: { type: "boolean" },
        },
      },
      500: errorResponseSchema,
    },
  },
};

export const sendOtpSchema = {
  schema: {
    body: {
      type: "object",
      required: ["email"],
      properties: {
        email: { type: "string", format: "email" },
        name: { type: "string", minLength: 2 },
      },
    },
    response: {
      200: {
        type: "object",
        properties: {
          message: { type: "string" },
        },
      },
      404: {
        type: "object",
        properties: {
          error: { type: "string" },
          needsName: { type: "boolean" },
        },
      },
      500: errorResponseSchema,
    },
  },
};

export const verifyOtpSchema = {
  schema: {
    body: {
      type: "object",
      required: ["email", "otp"],
      properties: {
        email: { type: "string", format: "email" },
        otp: { type: "string", minLength: 6, maxLength: 6 },
      },
    },
    response: {
      200: {
        type: "object",
        properties: {
          message: { type: "string" },
          token: { type: "string" },
          user: userResponseSchema,
        },
      },
      400: errorResponseSchema,
      401: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const getMeSchema = {
  schema: {
    response: {
      200: {
        type: "object",
        properties: {
          user: userResponseSchema,
        },
      },
      401: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const passwordCodeSchema = {
  schema: {
    response: {
      200: { type: "object", properties: { message: { type: "string" } } },
      401: errorResponseSchema,
      404: errorResponseSchema,
      429: errorResponseSchema,
      500: errorResponseSchema,
      503: errorResponseSchema,
    },
  },
};

export const updatePasswordSchema = {
  schema: {
    body: {
      type: "object",
      additionalProperties: false,
      required: ["newPassword"],
      properties: {
        newPassword: { type: "string", minLength: 8, maxLength: 128 },
        currentPassword: { type: "string", maxLength: 128 },
        code: { type: "string", pattern: "^[0-9]{6}$" },
      },
    },
    response: {
      200: { type: "object", properties: { hasPassword: { type: "boolean" } } },
      400: errorResponseSchema,
      401: errorResponseSchema,
      404: errorResponseSchema,
      429: errorResponseSchema,
      500: errorResponseSchema,
      503: errorResponseSchema,
    },
  },
};

export const unlinkGoogleSchema = {
  schema: {
    response: {
      200: { type: "object", properties: { googleLinked: { type: "boolean" } } },
      400: errorResponseSchema,
      401: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const getSessionsSchema = {
  schema: {
    response: {
      200: {
        type: "object",
        properties: {
          sessions: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                browser: { type: "string" },
                os: { type: "string" },
                device: { type: "string", enum: ["desktop", "mobile"] },
                location: { type: ["string", "null"] },
                createdAt: { type: "string" },
                current: { type: "boolean" },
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

export const updateMeSchema = {
  schema: {
    body: {
      type: "object",
      additionalProperties: false,
      properties: {
        name: { type: "string", minLength: 1, maxLength: 255 },
        description: { type: ["string", "null"], maxLength: 500 },
        slug: { type: "string", minLength: 1, maxLength: 64 },
        avatarUrl: { type: ["string", "null"], maxLength: 2048 },
        socialLinks: socialLinksSchema,
      },
    },
    response: {
      200: {
        type: "object",
        properties: {
          user: userResponseSchema,
        },
      },
      400: errorResponseSchema,
      401: errorResponseSchema,
      404: errorResponseSchema,
      409: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const googleOAuthInitiateSchema = {
  schema: {
    querystring: {
      type: "object",
      properties: {
        redirect: { type: "string" },
        mode: { type: "string", enum: ["popup", "redirect"] },
      },
    },
  },
};

export const googleOAuthCallbackSchema = {
  schema: {
    querystring: {
      type: "object",
      properties: {
        code: { type: "string" },
        state: { type: "string" },
        error: { type: "string" },
      },
    },
  },
};
