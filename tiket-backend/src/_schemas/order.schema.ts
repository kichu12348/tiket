const uuid = { type: "string", format: "uuid" };
const guestIdentity = {
  type: "object",
  additionalProperties: false,
  required: ["name", "email"],
  properties: {
    name: { type: "string", minLength: 1, maxLength: 255 },
    email: { type: "string", format: "email", maxLength: 255 },
  },
};

export const checkoutBody = {
  type: "object",
  additionalProperties: false,
  required: ["eventId", "ticketTypeId"],
  properties: {
    eventId: uuid,
    ticketTypeId: uuid,
    code: { type: "string", maxLength: 64 },
    guest: guestIdentity,
    formResponses: {
      type: "array",
      maxItems: 100,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["fieldId", "responseValue"],
        properties: {
          fieldId: uuid,
          responseValue: { type: "string", maxLength: 10000 },
        },
      },
    },
  },
};
export const createOrderSchema = { schema: { body: checkoutBody } };

export const checkEmailSchema = {
  schema: {
    body: {
      type: "object",
      additionalProperties: false,
      required: ["eventId", "email"],
      properties: {
        eventId: uuid,
        email: { type: "string", format: "email", maxLength: 255 },
      },
    },
  },
};
export const orderParamsSchema = {
  schema: {
    params: {
      type: "object",
      required: ["orderId"],
      properties: { orderId: uuid },
    },
  },
};
