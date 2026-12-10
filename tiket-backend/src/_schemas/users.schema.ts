import { errorResponseSchema, socialLinksSchema } from "./auth.schema";

export const getPublicProfileSchema = {
  schema: {
    params: {
      type: "object",
      required: ["username"],
      properties: { username: { type: "string", minLength: 1, maxLength: 64 } },
    },
    response: {
      200: {
        type: "object",
        properties: {
          user: {
            type: "object",
            properties: {
              name: { type: "string" },
              avatarUrl: { type: ["string", "null"] },
              description: { type: ["string", "null"] },
              slug: { type: "string" },
              socialLinks: socialLinksSchema,
            },
          },
        },
      },
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};
