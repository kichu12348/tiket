import { errorResponseSchema, socialLinksSchema } from "./auth.schema";

const hostedEventSchema = {
  type: "object",
  properties: {
    title: { type: "string" },
    slug: { type: "string" },
    coverImage: { type: ["string", "null"] },
    themeColor: { type: ["string", "null"] },
    startDate: { type: "string" },
    endDate: { type: "string" },
    timezone: { type: "string" },
    locationType: { type: "string", enum: ["online", "offline", "hybrid"] },
    locationName: { type: ["string", "null"] },
  },
};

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
              joinedAt: { type: "string" },
              hostedCount: { type: "integer" },
              upcomingEvents: { type: "array", items: hostedEventSchema },
              pastEvents: { type: "array", items: hostedEventSchema },
            },
          },
        },
      },
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};
