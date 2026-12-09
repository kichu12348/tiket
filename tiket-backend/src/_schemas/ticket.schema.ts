const locationDetailsSchema = {
  type: ["object", "null"],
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
  additionalProperties: true,
};

const ticketPassResponseSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    qrCode: { type: "string" },
    status: { type: "string" },
    createdAt: { type: "string" },
    event: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        slug: { type: "string" },
        startDate: { type: "string" },
        endDate: { type: ["string", "null"] },
        locationType: { type: "string" },
        locationDetails: locationDetailsSchema,
        timezone: { type: "string" },
        coverImage: { type: ["string", "null"] },
      },
    },
    ticketType: {
      type: "object",
      properties: {
        id: { type: "string" },
        name: { type: "string" },
        price: { type: "string" },
        description: { type: ["string", "null"] },
        isTransferable: { type: "boolean" },
        isRefundable: { type: "boolean" },
        templateImageUrl: { type: ["string", "null"] },
        templateConfig: {
          type: ["object", "null"],
          additionalProperties: true,
        },
      },
    },
    attendee: {
      type: "object",
      properties: {
        id: { type: "string" },
        name: { type: "string" },
        email: { type: "string" },
      },
    },
    order: {
      type: "object",
      properties: {
        id: { type: "string" },
        totalAmount: { type: "string" },
        paymentStatus: { type: "string" },
        createdAt: { type: "string" },
      },
    },
    responses: {
      type: "array",
      items: {
        type: "object",
        properties: {
          fieldId: { type: "string" },
          name: { type: "string" },
          label: { type: "string" },
          value: { type: ["string", "null"] },
        },
      },
    },
    refundRequest: {
      type: ["object", "null"],
      properties: {
        id: { type: "string" },
        status: { type: "string" },
        amount: { type: "string" },
        reason: { type: ["string", "null"] },
        createdAt: { type: "string" },
      },
    },
  },
};

const errorResponseSchema = {
  type: "object",
  properties: { error: { type: "string" } },
};

export const getTicketPassSchema = {
  schema: {
    params: {
      type: "object",
      required: ["ticketId"],
      properties: {
        ticketId: { type: "string" },
      },
    },
    response: {
      200: ticketPassResponseSchema,
      401: errorResponseSchema,
      403: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

const registrationLocationSchema = {
  type: "object",
  properties: {
    type: { type: "string" },
    details: {
      type: ["object", "null"],
      properties: {
        name: { type: ["string", "null"] },
        address: { type: ["string", "null"] },
        city: { type: ["string", "null"] },
        state: { type: ["string", "null"] },
        country: { type: ["string", "null"] },
        link: { type: ["string", "null"] },
        placeId: { type: ["string", "null"] },
        lat: { type: ["number", "null"] },
        lng: { type: ["number", "null"] },
      },
    },
  },
};

const registrationTicketSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    orderId: { type: "string" },
    ticketTypeName: { type: "string" },
    code: { type: "string" },
    holderName: { type: "string" },
    status: { type: "string" },
    checkedInAt: { type: ["string", "null"] },
    pendingTransferTo: { type: ["string", "null"] },
    refundRequest: {
      type: ["object", "null"],
      properties: {
        id: { type: "string" },
        status: { type: "string" },
        amountPaise: { type: "integer" },
        createdAt: { type: "string" },
      },
    },
    responses: {
      type: "array",
      items: {
        type: "object",
        properties: {
          fieldId: { type: "string" },
          label: { type: "string" },
          value: { type: "string" },
        },
      },
    },
  },
};

const receiptLineItemSchema = {
  type: "object",
  properties: {
    ticketId: { type: "string" },
    name: { type: "string" },
    unitPricePaise: { type: "integer" },
    discountPaise: { type: "integer" },
    taxPaise: { type: "integer" },
    platformFeePaise: { type: "integer" },
    feeTaxPaise: { type: "integer" },
    gatewayFeePaise: { type: "integer" },
    totalPaise: { type: "integer" },
  },
};

const registrationOrderSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    reference: { type: "string" },
    createdAt: { type: "string" },
    registrationStatus: { type: "string" },
    paymentStatus: { type: "string" },
    isFree: { type: "boolean" },
    currency: { type: "string" },
    paymentProvider: { type: ["string", "null"] },
    transactionId: { type: ["string", "null"] },
    paidAt: { type: ["string", "null"] },
    couponCode: { type: ["string", "null"] },
    items: { type: "array", items: receiptLineItemSchema },
    totals: {
      type: "object",
      properties: {
        subtotalPaise: { type: "integer" },
        discountPaise: { type: "integer" },
        taxPaise: { type: "integer" },
        feesPaise: { type: "integer" },
        totalPaise: { type: "integer" },
        refundedPaise: { type: "integer" },
        netPaidPaise: { type: "integer" },
      },
    },
    refunds: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          amountPaise: { type: "integer" },
          status: { type: "string" },
          createdAt: { type: "string" },
          providerRefundId: { type: ["string", "null"] },
        },
      },
    },
  },
};

export const getEventRegistrationSchema = {
  schema: {
    params: {
      type: "object",
      required: ["eventId"],
      properties: { eventId: { type: "string", format: "uuid" } },
    },
    response: {
      200: {
        type: "object",
        properties: {
          eventId: { type: "string" },
          status: { type: "string" },
          location: registrationLocationSchema,
          tickets: { type: "array", items: registrationTicketSchema },
          orders: { type: "array", items: registrationOrderSchema },
        },
      },
      400: errorResponseSchema,
      401: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const initiateTransferSchema = {
  schema: {
    params: {
      type: "object",
      required: ["ticketId"],
      properties: { ticketId: { type: "string" } },
    },
    body: {
      type: "object",
      required: ["targetEmail"],
      properties: {
        targetEmail: { type: "string", format: "email" },
      },
    },
    response: {
      201: {
        type: "object",
        properties: {
          id: { type: "string" },
          ticketId: { type: "string" },
          fromUserId: { type: "string" },
          toUserId: { type: "string" },
          status: { type: "string" },
          createdAt: { type: "string" },
        },
      },
      400: errorResponseSchema,
      401: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const acceptTransferSchema = {
  schema: {
    params: {
      type: "object",
      required: ["transferId"],
      properties: { transferId: { type: "string" } },
    },
    response: {
      200: {
        type: "object",
        properties: {
          message: { type: "string" },
          transfer: {
            type: "object",
            properties: {
              id: { type: "string" },
              ticketId: { type: "string" },
              fromUserId: { type: "string" },
              toUserId: { type: "string" },
              status: { type: "string" },
              createdAt: { type: "string" },
            },
          },
        },
      },
      400: errorResponseSchema,
      401: errorResponseSchema,
      404: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const getMyTicketsSchema = {
  schema: {
    response: {
      200: {
        type: "object",
        properties: {
          tickets: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                qrCode: { type: "string" },
                status: { type: "string" },
                createdAt: { type: "string" },
                event: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    title: { type: "string" },
                    slug: { type: "string" },
                    startDate: { type: "string" },
                    endDate: { type: ["string", "null"] },
                    locationType: { type: "string" },
                    coverImage: { type: ["string", "null"] },
                  },
                },
                ticketType: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    name: { type: "string" },
                    price: { type: "string" },
                  },
                },
              },
            },
          },
          incomingTransfers: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                ticketId: { type: "string" },
                status: { type: "string" },
                createdAt: { type: "string" },
                ticket: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    status: { type: "string" },
                  },
                },
                event: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    title: { type: "string" },
                    slug: { type: "string" },
                  },
                },
                sender: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    name: { type: "string" },
                    email: { type: "string" },
                  },
                },
              },
            },
          },
          outgoingTransfers: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                ticketId: { type: "string" },
                toUserId: { type: "string" },
                status: { type: "string" },
                createdAt: { type: "string" },
                recipient: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    name: { type: "string" },
                    email: { type: "string" },
                  },
                },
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

export const cancelTicketSchema = {
  schema: {
    params: {
      type: "object",
      required: ["ticketId"],
      properties: { ticketId: { type: "string" } },
    },
    response: {
      200: {
        type: "object",
        properties: {
          message: { type: "string" },
          ticketId: { type: "string" },
        },
      },
      400: errorResponseSchema,
      401: errorResponseSchema,
      403: errorResponseSchema,
      404: errorResponseSchema,
      409: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const requestRefundSchema = {
  schema: {
    params: {
      type: "object",
      required: ["ticketId"],
      properties: { ticketId: { type: "string" } },
    },
    body: {
      type: "object",
      additionalProperties: false,
      properties: {
        reason: { type: "string", maxLength: 500 },
      },
    },
    response: {
      201: {
        type: "object",
        properties: {
          id: { type: "string" },
          ticketId: { type: "string" },
          orderId: { type: "string" },
          userId: { type: "string" },
          amount: { type: "string" },
          status: { type: "string" },
          reason: { type: ["string", "null"] },
          createdAt: { type: "string" },
          updatedAt: { type: "string" },
        },
      },
      400: errorResponseSchema,
      401: errorResponseSchema,
      403: errorResponseSchema,
      404: errorResponseSchema,
      409: errorResponseSchema,
      500: errorResponseSchema,
    },
  },
};

export const cancelTransferSchema = {
  schema: {
    params: {
      type: "object",
      required: ["transferId"],
      properties: { transferId: { type: "string" } },
    },
    response: {
      200: {
        type: "object",
        properties: {
          message: { type: "string" },
          transfer: {
            type: "object",
            properties: {
              id: { type: "string" },
              ticketId: { type: "string" },
              fromUserId: { type: "string" },
              toUserId: { type: "string" },
              status: { type: "string" },
              createdAt: { type: "string" },
            },
          },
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
