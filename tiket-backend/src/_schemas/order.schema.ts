const uuid = { type: "string", format: "uuid" };
export const checkoutBody = {
  type: "object",
  additionalProperties: false,
  required: ["eventId", "ticketTypeId"],
  properties: {
    eventId: uuid,
    ticketTypeId: uuid,
    code: { type: "string", maxLength: 64 },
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
export const orderParamsSchema = {
  schema: {
    params: {
      type: "object",
      required: ["orderId"],
      properties: { orderId: uuid },
    },
  },
};
