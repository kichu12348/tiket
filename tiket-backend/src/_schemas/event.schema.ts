const locationDetailsSchema = {
  type: "object",
  properties: {
    name: { type: ["string", "null"] },
    address: { type: ["string", "null"] },
    city: { type: ["string", "null"] },
    state: { type: ["string", "null"] },
    country: { type: ["string", "null"] },
    placeId: { type: ["string", "null"] },
    lat: { type: ["number", "null"] },
    lng: { type: ["number", "null"] },
    link: { type: ["string", "null"] },
  },
};

const socialLinksSchema = {
  type: ["object", "null"],
  properties: {
    website: { type: ["string", "null"] },
    instagram: { type: ["string", "null"] },
    twitter: { type: ["string", "null"] },
    linkedin: { type: ["string", "null"] },
    youtube: { type: ["string", "null"] },
    community: { type: ["string", "null"] },
  },
  additionalProperties: true,
};

const eventThemeSwatchSchema = {
  type: "object",
  required: ["color"],
  properties: {
    color: { type: "string" },
    percentage: { type: "number" },
  },
};

const eventThemePaletteSchema = {
  type: ["object", "null"],
  properties: {
    colors: { type: "array", items: { type: "string" } },
    vibrant: { type: "array", items: eventThemeSwatchSchema },
    neutral: { type: "array", items: eventThemeSwatchSchema },
  },
};

const eventThemeSchema = {
  type: "object",
  required: ["preset", "mode", "color", "fontFamily"],
  properties: {
    preset: { type: "string", const: "minimal" },
    mode: { type: "string", const: "dark" },
    color: { type: "string" },
    fontFamily: { type: "string" },
    extractedPalette: eventThemePaletteSchema,
  },
};

const eventResponseObj = {
  type: "object",
  properties: {
    id: { type: "string" },
    title: { type: "string" },
    description: { type: ["string", "null"] },
    coverImage: { type: ["string", "null"] },
    theme: eventThemeSchema,
    locationType: { type: "string", enum: ["online", "offline", "hybrid"] },
    locationDetails: locationDetailsSchema,
    socialLinks: socialLinksSchema,
    startDate: { type: "string", format: "date-time" },
    endDate: { type: "string", format: "date-time" },
    timezone: { type: "string" },
    registrationStart: { type: ["string", "null"], format: "date-time" },
    registrationEnd: { type: ["string", "null"], format: "date-time" },
    requireApproval: { type: "boolean" },
    capacity: { type: ["integer", "null"] },
    overbookingLimit: { type: "integer" },
    platformFeeBps: { type: "integer" },
    status: {
      type: "string",
      enum: ["draft", "published", "completed", "cancelled"],
    },
    slug: { type: "string" },
    organizationId: { type: "string" },
    isAssociated: { type: "boolean" },
    role: { type: ["string", "null"] },
    createdAt: { type: "string", format: "date-time" },
    updatedAt: { type: "string", format: "date-time" },
  },
};

const errorResponseSchema = {
  type: "object",
  properties: { error: { type: "string" } },
};

export const createEventSchema = {
  schema: {
    body: {
      type: "object",
      required: ["title", "startDate", "endDate"],
      properties: {
        title: { type: "string", minLength: 3 },
        description: { type: "string" },
        coverImage: { type: "string" },
        theme: eventThemeSchema,
        locationType: { type: "string", enum: ["online", "offline", "hybrid"] },
        locationDetails: locationDetailsSchema,
        socialLinks: socialLinksSchema,
        startDate: { type: "string", format: "date-time" },
        endDate: { type: "string", format: "date-time" },
        timezone: { type: "string" },
        registrationStart: { type: "string", format: "date-time" },
        registrationEnd: { type: "string", format: "date-time" },
        requireApproval: { type: "boolean" },
        capacity: { type: ["integer", "null"] },
        overbookingLimit: { type: "integer", minimum: 0 },
        status: { type: "string", enum: ["draft", "published"] },
      },
    },
    response: {
      201: eventResponseObj,
      400: errorResponseSchema,
      401: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const updateEventSchema = {
  schema: {
    params: {
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
    },
    body: {
      type: "object",
      properties: {
        title: { type: "string", minLength: 3 },
        description: { type: "string" },
        coverImage: { type: "string" },
        theme: eventThemeSchema,
        locationType: { type: "string", enum: ["online", "offline", "hybrid"] },
        locationDetails: locationDetailsSchema,
        socialLinks: socialLinksSchema,
        startDate: { type: "string", format: "date-time" },
        endDate: { type: "string", format: "date-time" },
        timezone: { type: "string" },
        registrationStart: { type: "string", format: "date-time" },
        registrationEnd: { type: "string", format: "date-time" },
        requireApproval: { type: "boolean" },
        capacity: { type: ["integer", "null"] },
        overbookingLimit: { type: "integer", minimum: 0 },
        status: {
          type: "string",
          enum: ["draft", "published", "completed", "cancelled"],
        },
      },
      minProperties: 1,
    },
    response: {
      200: eventResponseObj,
      400: errorResponseSchema,
      401: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const updateEventSlugSchema = {
  schema: {
    params: {
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
    },
    body: {
      type: "object",
      required: ["slug"],
      properties: { slug: { type: "string" } },
    },
    response: {
      200: {
        type: "object",
        properties: {
          message: { type: "string" },
          slug: { type: "string" },
          id: { type: "string" },
        },
      },
      400: errorResponseSchema,
      401: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const getEventsSchema = {
  schema: {
    response: {
      200: {
        type: "array",
        items: eventResponseObj,
      },
      401: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const getEventByIdSchema = {
  schema: {
    params: {
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
    },
    response: {
      200: eventResponseObj,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const getEventBySlugSchema = {
  schema: {
    params: {
      type: "object",
      required: ["slug"],
      properties: { slug: { type: "string" } },
    },
    response: {
      200: eventResponseObj,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const deleteEventSchema = {
  schema: {
    params: {
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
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

export const getEventHostsSchema = {
  schema: {
    params: {
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
    },
    response: {
      200: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            avatarUrl: { type: ["string", "null"] },
            role: { type: "string" },
            displayTitle: { type: ["string", "null"] },
            isCreator: { type: "boolean" },
          },
        },
      },
      401: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};
