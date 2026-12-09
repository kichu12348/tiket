export const sweepSchema = {
  schema: {
    headers: {
      type: "object",
      properties: {
        authorization: { type: "string", maxLength: 512 },
      },
    },
    response: {
      202: {
        type: "object",
        required: ["status"],
        properties: { status: { type: "string" } },
      },
      401: {
        type: "object",
        required: ["error"],
        properties: { error: { type: "string" } },
      },
      409: {
        type: "object",
        required: ["error"],
        properties: { error: { type: "string" } },
      },
      503: {
        type: "object",
        required: ["error"],
        properties: { error: { type: "string" } },
      },
    },
  },
};
