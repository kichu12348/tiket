import db from "@db";
import {
  checkIns,
  coupons,
  events,
  formResponses,
  forms,
  orderItems,
  orders,
  paymentAttempts,
  refundRequests,
  refunds,
  ticketTransfers,
  tickets,
  ticketTypes,
  users,
} from "@db/schema";
import { and, desc, eq, inArray, max, notInArray } from "drizzle-orm";
import { HttpError } from "../utils/errors";
import { toPaise } from "../utils/money";
import { formatResponseValue } from "../utils/response-values";

export type RegistrationStatus =
  | "confirmed"
  | "pending_approval"
  | "declined"
  | "cancelled"
  | "refund_pending";

export type RegistrationTicketStatus =
  | "pending"
  | "pending_approval"
  | "active"
  | "used"
  | "refunded"
  | "cancelled"
  | "transferred";

type PaymentStatus =
  | "pending"
  | "success"
  | "failed"
  | "refunded"
  | "partially_refunded";

type RefundRequestStatus = "pending" | "approved" | "rejected" | "processed";

type RefundStatus =
  | "requested"
  | "processing"
  | "uncertain"
  | "processed"
  | "failed";

type LocationType = "online" | "offline" | "hybrid";

export interface RegistrationLocationDetails {
  name: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  link: string | null;
  placeId: string | null;
  lat: number | null;
  lng: number | null;
}

export interface RegistrationLocation {
  type: LocationType;
  details: RegistrationLocationDetails | null;
}

export interface RegistrationTicket {
  id: string;
  orderId: string;
  ticketTypeName: string;
  code: string;
  holderName: string;
  status: RegistrationTicketStatus;
  checkedInAt: string | null;
  pendingTransferTo: string | null;
  refundRequest: {
    id: string;
    status: RefundRequestStatus;
    amountPaise: number;
    createdAt: string;
  } | null;
  responses: { fieldId: string; label: string; value: string }[];
}

export interface ReceiptLineItem {
  ticketId: string;
  name: string;
  unitPricePaise: number;
  discountPaise: number;
  taxPaise: number;
  platformFeePaise: number;
  feeTaxPaise: number;
  gatewayFeePaise: number;
  totalPaise: number;
}

export interface ReceiptRefund {
  id: string;
  amountPaise: number;
  status: RefundStatus;
  createdAt: string;
  providerRefundId: string | null;
}

export interface RegistrationOrder {
  id: string;
  reference: string;
  createdAt: string;
  registrationStatus: RegistrationStatus;
  paymentStatus: PaymentStatus;
  isFree: boolean;
  currency: string;
  paymentProvider: string | null;
  transactionId: string | null;
  paidAt: string | null;
  couponCode: string | null;
  items: ReceiptLineItem[];
  totals: {
    subtotalPaise: number;
    discountPaise: number;
    taxPaise: number;
    feesPaise: number;
    totalPaise: number;
    refundedPaise: number;
    netPaidPaise: number;
  };
  refunds: ReceiptRefund[];
}

export interface EventRegistrationResponse {
  eventId: string;
  status: RegistrationStatus;
  location: RegistrationLocation;
  tickets: RegistrationTicket[];
  orders: RegistrationOrder[];
}

/** Rows as loaded from the database, before they are shaped for the client. */
export interface TicketRow {
  id: string;
  orderId: string;
  orderRegistrationStatus: RegistrationStatus;
  ticketTypeName: string;
  code: string;
  holderName: string;
  status: RegistrationTicketStatus;
  checkedInAt: Date | null;
  pendingTransferTo: string | null;
  refundRequest: {
    id: string;
    status: RefundRequestStatus;
    amount: string;
    createdAt: Date;
  } | null;
  responses: { fieldId: string; label: string; value: string | null }[];
}

export interface OrderItemRow {
  ticketId: string;
  name: string;
  unitPricePaise: number;
  discountPaise: number;
  ticketTaxPaise: number;
  platformFeePaise: number;
  feeTaxPaise: number;
  gatewayFeePaise: number;
  passFeeToCustomer: boolean;
}

export interface RefundRow {
  id: string;
  amountPaise: number;
  status: RefundStatus;
  createdAt: Date;
  providerRefundId: string | null;
}

export interface OrderRow {
  id: string;
  createdAt: Date;
  registrationStatus: RegistrationStatus;
  paymentStatus: PaymentStatus;
  totalPaise: number;
  currency: string;
  paymentProvider: string | null;
  paymentId: string | null;
  paidAt: Date | null;
  couponCode: string | null;
  items: OrderItemRow[];
  refunds: RefundRow[];
}

export interface RegistrationRows {
  eventId: string;
  locationType: LocationType;
  locationDetails: unknown;
  tickets: TicketRow[];
  orders: OrderRow[];
}

const HIDDEN_ORDER_STATES = ["checkout", "expired"] as const;
const PAID_PAYMENT_STATES: PaymentStatus[] = [
  "success",
  "partially_refunded",
  "refunded",
];

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

export function deriveRegistrationStatus(
  ticketRows: Pick<TicketRow, "status" | "orderRegistrationStatus">[],
  orderRows: Pick<OrderRow, "registrationStatus">[],
): RegistrationStatus {
  if (
    ticketRows.some(
      (t) =>
        (t.status === "active" || t.status === "used") &&
        t.orderRegistrationStatus === "confirmed",
    )
  )
    return "confirmed";
  if (
    orderRows.some((o) => o.registrationStatus === "pending_approval") ||
    ticketRows.some((t) => t.status === "pending_approval")
  )
    return "pending_approval";
  if (orderRows.some((o) => o.registrationStatus === "refund_pending"))
    return "refund_pending";
  if (orderRows.some((o) => o.registrationStatus === "declined"))
    return "declined";
  return "cancelled";
}

/**
 * Venue name, address and meeting link are only for confirmed attendees. The
 * public event page already hides them ("Register to See Address").
 */
export function redactLocation(
  status: RegistrationStatus,
  type: LocationType,
  rawDetails: unknown,
): RegistrationLocation {
  const record = asRecord(rawDetails);
  if (!record) return { type, details: null };
  const full = status === "confirmed";
  return {
    type,
    details: {
      name: full ? str(record.name) : null,
      address: full ? str(record.address) : null,
      city: str(record.city),
      state: str(record.state),
      country: str(record.country),
      link: full ? str(record.link) : null,
      placeId: full ? str(record.placeId) : null,
      lat: full ? num(record.lat) : null,
      lng: full ? num(record.lng) : null,
    },
  };
}

function buildTicket(row: TicketRow): RegistrationTicket {
  return {
    id: row.id,
    orderId: row.orderId,
    ticketTypeName: row.ticketTypeName,
    code: row.code,
    holderName: row.holderName,
    status: row.status,
    checkedInAt: row.checkedInAt ? row.checkedInAt.toISOString() : null,
    pendingTransferTo: row.pendingTransferTo,
    refundRequest: row.refundRequest
      ? {
          id: row.refundRequest.id,
          status: row.refundRequest.status,
          amountPaise: toPaise(row.refundRequest.amount),
          createdAt: row.refundRequest.createdAt.toISOString(),
        }
      : null,
    responses: row.responses.flatMap((r) => {
      const value = r.value?.trim();
      return value ? [{ fieldId: r.fieldId, label: r.label, value }] : [];
    }),
  };
}

function buildLineItem(item: OrderItemRow): ReceiptLineItem {
  // Fees the organizer absorbs are not part of what the buyer paid.
  const charged = item.passFeeToCustomer;
  const platformFeePaise = charged ? item.platformFeePaise : 0;
  const feeTaxPaise = charged ? item.feeTaxPaise : 0;
  const gatewayFeePaise = charged ? item.gatewayFeePaise : 0;
  return {
    ticketId: item.ticketId,
    name: item.name,
    unitPricePaise: item.unitPricePaise,
    discountPaise: item.discountPaise,
    taxPaise: item.ticketTaxPaise,
    platformFeePaise,
    feeTaxPaise,
    gatewayFeePaise,
    totalPaise:
      item.unitPricePaise -
      item.discountPaise +
      item.ticketTaxPaise +
      platformFeePaise +
      feeTaxPaise +
      gatewayFeePaise,
  };
}

function buildOrder(row: OrderRow): RegistrationOrder {
  const items = row.items.map(buildLineItem);
  const sum = (pick: (item: ReceiptLineItem) => number) =>
    items.reduce((total, item) => total + pick(item), 0);
  const subtotalPaise = sum((i) => i.unitPricePaise);
  const discountPaise = sum((i) => i.discountPaise);
  const taxPaise = sum((i) => i.taxPaise);
  const feesPaise = sum(
    (i) => i.platformFeePaise + i.feeTaxPaise + i.gatewayFeePaise,
  );
  const totalPaise = subtotalPaise - discountPaise + taxPaise + feesPaise;
  const refundedPaise = row.refunds
    .filter((r) => r.status === "processed")
    .reduce((total, r) => total + r.amountPaise, 0);
  const isPaid = PAID_PAYMENT_STATES.includes(row.paymentStatus);
  const isFree = row.totalPaise === 0;
  return {
    id: row.id,
    reference: row.id.slice(0, 8).toUpperCase(),
    createdAt: row.createdAt.toISOString(),
    registrationStatus: row.registrationStatus,
    paymentStatus: row.paymentStatus,
    isFree,
    currency: row.currency,
    paymentProvider: isFree ? null : row.paymentProvider,
    transactionId: isFree ? null : row.paymentId,
    paidAt: isPaid && row.paidAt ? row.paidAt.toISOString() : null,
    couponCode: row.couponCode,
    items,
    totals: {
      subtotalPaise,
      discountPaise,
      taxPaise,
      feesPaise,
      totalPaise,
      refundedPaise,
      netPaidPaise: isPaid ? Math.max(totalPaise - refundedPaise, 0) : 0,
    },
    refunds: row.refunds.map((r) => ({
      id: r.id,
      amountPaise: r.amountPaise,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      providerRefundId: r.providerRefundId,
    })),
  };
}

/** Pure: shapes loaded rows into the client payload. No I/O. */
export function buildRegistrationPayload(
  rows: RegistrationRows,
): EventRegistrationResponse {
  const status = deriveRegistrationStatus(rows.tickets, rows.orders);
  return {
    eventId: rows.eventId,
    status,
    location: redactLocation(status, rows.locationType, rows.locationDetails),
    tickets: rows.tickets.map(buildTicket),
    orders: rows.orders.map(buildOrder),
  };
}

export async function loadRegistrationRows(
  eventId: string,
  userId: string,
): Promise<RegistrationRows> {
  const [event] = await db
    .select({
      id: events.id,
      locationType: events.locationType,
      locationDetails: events.locationDetails,
    })
    .from(events)
    .where(eq(events.id, eventId));
  if (!event) throw new HttpError(404, "Event not found.");

  const ticketRows = await db
    .select({
      id: tickets.id,
      orderId: tickets.orderId,
      orderRegistrationStatus: orders.registrationStatus,
      typeName: ticketTypes.name,
      itemName: orderItems.name,
      code: tickets.qrCode,
      holderName: users.name,
      status: tickets.status,
    })
    .from(tickets)
    .innerJoin(orders, eq(orders.id, tickets.orderId))
    .innerJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
    .innerJoin(users, eq(users.id, tickets.userId))
    .leftJoin(orderItems, eq(orderItems.ticketId, tickets.id))
    .where(
      and(
        eq(tickets.eventId, eventId),
        eq(tickets.userId, userId),
        notInArray(orders.registrationStatus, [...HIDDEN_ORDER_STATES]),
      ),
    )
    .orderBy(tickets.createdAt, tickets.id);

  const orderRows = await db
    .select({
      id: orders.id,
      createdAt: orders.createdAt,
      registrationStatus: orders.registrationStatus,
      paymentStatus: orders.paymentStatus,
      totalPaise: orders.totalPaise,
      currency: orders.currency,
      paymentProvider: orders.paymentProvider,
      paymentId: orders.paymentId,
      couponCode: coupons.code,
    })
    .from(orders)
    .leftJoin(coupons, eq(coupons.id, orders.couponId))
    .where(
      and(
        eq(orders.eventId, eventId),
        eq(orders.userId, userId),
        notInArray(orders.registrationStatus, [...HIDDEN_ORDER_STATES]),
      ),
    )
    .orderBy(desc(orders.createdAt), desc(orders.id));

  const ticketIds = ticketRows.map((t) => t.id);
  const orderIds = orderRows.map((o) => o.id);

  const itemRows = orderIds.length
    ? await db
        .select({
          orderId: orderItems.orderId,
          ticketId: orderItems.ticketId,
          name: orderItems.name,
          unitPricePaise: orderItems.unitPricePaise,
          discountPaise: orderItems.discountPaise,
          ticketTaxPaise: orderItems.ticketTaxPaise,
          platformFeePaise: orderItems.platformFeePaise,
          feeTaxPaise: orderItems.feeTaxPaise,
          gatewayFeePaise: orderItems.gatewayFeePaise,
          passFeeToCustomer: orderItems.passFeeToCustomer,
        })
        .from(orderItems)
        .where(inArray(orderItems.orderId, orderIds))
        .orderBy(orderItems.id)
    : [];

  const attemptRows = orderIds.length
    ? await db
        .select({
          orderId: paymentAttempts.orderId,
          paidAt: max(paymentAttempts.createdAt),
        })
        .from(paymentAttempts)
        .where(
          and(
            inArray(paymentAttempts.orderId, orderIds),
            eq(paymentAttempts.status, "captured"),
          ),
        )
        .groupBy(paymentAttempts.orderId)
    : [];

  const refundRows = orderIds.length
    ? await db
        .select({
          orderId: refunds.orderId,
          id: refunds.id,
          amountPaise: refunds.amountPaise,
          status: refunds.status,
          createdAt: refunds.createdAt,
          providerRefundId: refunds.providerRefundId,
        })
        .from(refunds)
        .where(inArray(refunds.orderId, orderIds))
        .orderBy(refunds.createdAt, refunds.id)
    : [];

  const checkInRows = ticketIds.length
    ? await db
        .select({
          ticketId: checkIns.ticketId,
          checkedInAt: max(checkIns.checkedInAt),
        })
        .from(checkIns)
        .where(inArray(checkIns.ticketId, ticketIds))
        .groupBy(checkIns.ticketId)
    : [];

  const refundRequestRows = ticketIds.length
    ? await db
        .select({
          id: refundRequests.id,
          ticketId: refundRequests.ticketId,
          status: refundRequests.status,
          amount: refundRequests.amount,
          createdAt: refundRequests.createdAt,
        })
        .from(refundRequests)
        .where(inArray(refundRequests.ticketId, ticketIds))
        .orderBy(desc(refundRequests.createdAt))
    : [];

  const transferRows = ticketIds.length
    ? await db
        .select({
          ticketId: ticketTransfers.ticketId,
          recipientEmail: users.email,
        })
        .from(ticketTransfers)
        .innerJoin(users, eq(users.id, ticketTransfers.toUserId))
        .where(
          and(
            inArray(ticketTransfers.ticketId, ticketIds),
            eq(ticketTransfers.fromUserId, userId),
            eq(ticketTransfers.status, "pending"),
          ),
        )
    : [];

  const [formRow] = await db
    .select({ fields: forms.fields })
    .from(forms)
    .where(and(eq(forms.eventId, eventId), eq(forms.type, "registration")));
  const labels = new Map((formRow?.fields ?? []).map((f) => [f.id, f.label]));

  const responseRows = ticketIds.length
    ? await db
        .select({
          ticketId: formResponses.ticketId,
          responses: formResponses.responses,
        })
        .from(formResponses)
        .where(
          and(
            inArray(formResponses.ticketId, ticketIds),
            eq(formResponses.type, "registration"),
          ),
        )
    : [];

  const checkedInAt = new Map(
    checkInRows.map((r) => [r.ticketId, r.checkedInAt]),
  );
  const latestRequest = new Map<string, (typeof refundRequestRows)[number]>();
  for (const row of refundRequestRows) {
    if (!latestRequest.has(row.ticketId)) latestRequest.set(row.ticketId, row);
  }
  const transferTo = new Map(
    transferRows.map((r) => [r.ticketId, r.recipientEmail]),
  );
  const responsesByTicket = new Map<
    string,
    { fieldId: string; label: string; value: string | null }[]
  >();
  for (const row of responseRows) {
    if (!row.ticketId) continue;
    const list = responsesByTicket.get(row.ticketId) ?? [];
    for (const r of row.responses ?? []) {
      const label = labels.get(r.fieldId);
      if (label) {
        list.push({
          fieldId: r.fieldId,
          label,
          value: formatResponseValue(r.responseValue),
        });
      }
    }
    responsesByTicket.set(row.ticketId, list);
  }
  const paidAt = new Map(attemptRows.map((r) => [r.orderId, r.paidAt]));

  return {
    eventId: event.id,
    locationType: event.locationType,
    locationDetails: event.locationDetails,
    tickets: ticketRows.map((t) => {
      const request = latestRequest.get(t.id);
      return {
        id: t.id,
        orderId: t.orderId,
        orderRegistrationStatus:
          t.orderRegistrationStatus as RegistrationStatus,
        ticketTypeName: t.itemName ?? t.typeName,
        code: t.code,
        holderName: t.holderName,
        status: t.status,
        checkedInAt: checkedInAt.get(t.id) ?? null,
        pendingTransferTo: transferTo.get(t.id) ?? null,
        refundRequest: request
          ? {
              id: request.id,
              status: request.status,
              amount: request.amount,
              createdAt: request.createdAt,
            }
          : null,
        responses: responsesByTicket.get(t.id) ?? [],
      };
    }),
    orders: orderRows.map((o) => ({
      id: o.id,
      createdAt: o.createdAt,
      registrationStatus: o.registrationStatus as RegistrationStatus,
      paymentStatus: o.paymentStatus,
      totalPaise: o.totalPaise,
      currency: o.currency,
      paymentProvider: o.paymentProvider,
      paymentId: o.paymentId,
      paidAt: paidAt.get(o.id) ?? null,
      couponCode: o.couponCode,
      items: itemRows.filter((i) => i.orderId === o.id),
      refunds: refundRows.filter((r) => r.orderId === o.id),
    })),
  };
}

/** Everything the signed-in user holds for one event, or null if nothing. */
export async function getEventRegistration(
  eventId: string,
  userId: string,
): Promise<EventRegistrationResponse | null> {
  const rows = await loadRegistrationRows(eventId, userId);
  if (rows.tickets.length === 0 && rows.orders.length === 0) return null;
  return buildRegistrationPayload(rows);
}
