import { emitEvent, lockEvent } from "../services/inventory.service";
import {
  createCheckout,
  checkoutStatus,
  commandKey,
} from "../services/checkout.service";
import { handleControllerError } from "../utils/errors";
import { verifyEventPermission } from "../utils/permissions";
import { changeAdmission } from "../utils/admission";
import type { FastifyRequest, FastifyReply } from "fastify";
import db from "@db";
import type {
  CustomInsightWidget,
  TicketFormResponseItem,
} from "@db/schema";
import {
  orderItems,
  refunds,
  tickets,
  events,
  ticketTypes,
  users,
  orders,
  checkIns,
  forms,
  formResponses,
} from "@db/schema";
import {
  eq,
  and,
  like,
  or,
  sql,
  desc,
  count,
  inArray,
  isNotNull,
} from "drizzle-orm";

export const getAttendees = async (
  request: FastifyRequest<{
    Params: { eventId: string };
    Querystring: {
      search?: string;
      ticketTypeId?: string;
      status?: string;
      paymentStatus?: string;
      page?: string;
      limit?: string;
    };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId } = request.params;

    const hasAccess = await verifyEventPermission(
      eventId,
      user.id,
      "view_guests",
    );
    if (!hasAccess) {
      return reply
        .status(403)
        .send({ error: "You do not have permission to view event attendees." });
    }

    const {
      search,
      ticketTypeId,
      status,
      paymentStatus,
      page = "1",
      limit = "10",
    } = request.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 10));
    const offset = (pageNum - 1) * limitNum;

    // Conditions
    const conditions = [eq(tickets.eventId, eventId)];
    if (!status)
      conditions.push(
        inArray(tickets.status, ["active", "used", "pending_approval"]),
      );

    if (ticketTypeId) {
      conditions.push(eq(tickets.ticketTypeId, ticketTypeId));
    }
    if (status) {
      conditions.push(
        eq(tickets.status, status as typeof tickets.$inferSelect.status),
      );
    }
    if (paymentStatus) {
      conditions.push(
        eq(
          orders.paymentStatus,
          paymentStatus as typeof orders.$inferSelect.paymentStatus,
        ),
      );
    }

    if (search && search.trim()) {
      const searchPattern = `%${search.trim()}%`;
      conditions.push(
        or(
          like(users.name, searchPattern),
          like(users.email, searchPattern),
          like(tickets.qrCode, searchPattern),
        )!,
      );
    }

    const whereClause = and(...conditions);

    // Total count query
    const totalResult = await db
      .select({ count: count() })
      .from(tickets)
      .innerJoin(users, eq(tickets.userId, users.id))
      .innerJoin(orders, eq(tickets.orderId, orders.id))
      .innerJoin(ticketTypes, eq(tickets.ticketTypeId, ticketTypes.id))
      .leftJoin(orderItems, eq(orderItems.ticketId, tickets.id))
      .where(whereClause);

    const total = totalResult[0]?.count || 0;

    // Main records query
    const rows = await db
      .select({
        ticket: tickets,
        user: {
          id: users.id,
          name: users.name,
          email: users.email,
        },
        ticketType: {
          id: ticketTypes.id,
          name: sql<string>`coalesce(${orderItems.name}, ${ticketTypes.name})`,
          price: sql<string>`coalesce(${orderItems.unitPricePaise}::numeric / 100, ${ticketTypes.price})::numeric(10, 2)::text`,
        },
        order: {
          id: orders.id,
          totalAmount: orders.totalAmount,
          paymentStatus: orders.paymentStatus,
          createdAt: orders.createdAt,
        },
      })
      .from(tickets)
      .innerJoin(users, eq(tickets.userId, users.id))
      .innerJoin(orders, eq(tickets.orderId, orders.id))
      .innerJoin(ticketTypes, eq(tickets.ticketTypeId, ticketTypes.id))
      .leftJoin(orderItems, eq(orderItems.ticketId, tickets.id))
      .where(whereClause)
      .orderBy(desc(tickets.createdAt))
      .limit(limitNum)
      .offset(offset);

    // Fetch check-in status for each ticket
    const ticketIds = rows.map((r) => r.ticket.id);
    let checkInMap: Record<string, string> = {};

    if (ticketIds.length > 0) {
      const checkInRows = await db
        .select({
          ticketId: checkIns.ticketId,
          checkedInAt: checkIns.checkedInAt,
        })
        .from(checkIns)
        .where(inArray(checkIns.ticketId, ticketIds))
        .orderBy(desc(checkIns.checkedInAt));

      for (const ci of checkInRows) {
        if (!checkInMap[ci.ticketId]) {
          checkInMap[ci.ticketId] = ci.checkedInAt.toISOString();
        }
      }
    }

    const canViewFinance = await verifyEventPermission(
      eventId,
      user.id,
      "view_payments",
    );
    const attendees = rows.map((r) => ({
      id: r.ticket.id,
      qrCode: r.ticket.qrCode,
      status: r.ticket.status,
      createdAt: r.ticket.createdAt.toISOString(),
      user: r.user,
      ticketType: r.ticketType,
      order: {
        id: r.order.id,
        totalAmount: canViewFinance ? r.order.totalAmount : "0.00",
        paymentStatus: r.order.paymentStatus,
        createdAt: r.order.createdAt.toISOString(),
      },
      checkedInAt: checkInMap[r.ticket.id] || null,
    }));

    return reply.status(200).send({
      attendees,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
    });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const getAttendeeStats = async (
  request: FastifyRequest<{ Params: { eventId: string } }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId } = request.params;

    const hasAccess = await verifyEventPermission(
      eventId,
      user.id,
      "view_analytics",
    );
    if (!hasAccess) {
      return reply
        .status(403)
        .send({ error: "You do not have permission to view event stats." });
    }

    // Total tickets count
    const totalAttendeesResult = await db
      .select({ count: count() })
      .from(tickets)
      .where(
        and(
          eq(tickets.eventId, eventId),
          inArray(tickets.status, ["active", "used", "pending_approval"]),
        ),
      );

    const totalAttendees = totalAttendeesResult[0]?.count || 0;

    // Checked in count (status === 'used' or check_ins recorded)
    const checkedInResult = await db
      .select({ count: count() })
      .from(checkIns)
      .innerJoin(tickets, eq(tickets.id, checkIns.ticketId))
      .where(and(eq(checkIns.eventId, eventId), eq(tickets.status, "used")));

    const checkedInCount = checkedInResult[0]?.count || 0;
    const pendingCount = Math.max(0, totalAttendees - checkedInCount);

    const [gross] = await db
      .select({ value: sql<string>`coalesce(sum(${orders.totalPaise}), 0)` })
      .from(orders)
      .where(and(eq(orders.eventId, eventId), isNotNull(orders.paymentId)));
    const [returned] = await db
      .select({ value: sql<string>`coalesce(sum(${refunds.amountPaise}), 0)` })
      .from(refunds)
      .innerJoin(
        orders,
        and(
          eq(refunds.orderId, orders.id),
          eq(refunds.paymentId, orders.paymentId),
        ),
      )
      .where(and(eq(orders.eventId, eventId), eq(refunds.status, "processed")));
    const totalRevenue = (await verifyEventPermission(
      eventId,
      user.id,
      "view_payments",
    ))
      ? (Number(gross?.value || 0) - Number(returned?.value || 0)) / 100
      : 0;

    // Breakdown by ticket type
    const types = await db
      .select({
        ticketTypeId: ticketTypes.id,
        ticketTypeName: ticketTypes.name,
        price: ticketTypes.price,
      })
      .from(ticketTypes)
      .where(eq(ticketTypes.eventId, eventId));

    const breakdownByTicketType = await Promise.all(
      types.map(async (t) => {
        const ticketCountRes = await db
          .select({ count: count() })
          .from(tickets)
          .where(
            and(
              eq(tickets.eventId, eventId),
              eq(tickets.ticketTypeId, t.ticketTypeId),
            ),
          );

        const checkedInRes = await db
          .select({ count: count() })
          .from(checkIns)
          .innerJoin(tickets, eq(checkIns.ticketId, tickets.id))
          .where(
            and(
              eq(tickets.eventId, eventId),
              eq(tickets.ticketTypeId, t.ticketTypeId),
            ),
          );

        return {
          ticketTypeId: t.ticketTypeId,
          ticketTypeName: t.ticketTypeName,
          count: ticketCountRes[0]?.count || 0,
          checkedInCount: checkedInRes[0]?.count || 0,
          price: t.price,
        };
      }),
    );

    return reply.status(200).send({
      totalAttendees,
      checkedInCount,
      pendingCount,
      totalRevenue,
      breakdownByTicketType,
    });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const getAttendeeById = async (
  request: FastifyRequest<{
    Params: { eventId: string; ticketId: string };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId, ticketId } = request.params;

    const hasAccess = await verifyEventPermission(
      eventId,
      user.id,
      "view_guests",
    );
    if (!hasAccess) {
      return reply
        .status(403)
        .send({ error: "You do not have permission to view this attendee." });
    }

    const rows = await db
      .select({
        ticket: tickets,
        user: {
          id: users.id,
          name: users.name,
          email: users.email,
        },
        ticketType: {
          id: ticketTypes.id,
          name: sql<string>`coalesce(${orderItems.name}, ${ticketTypes.name})`,
          price: sql<string>`coalesce(${orderItems.unitPricePaise}::numeric / 100, ${ticketTypes.price})::numeric(10, 2)::text`,
        },
        order: {
          id: orders.id,
          totalAmount: orders.totalAmount,
          paymentStatus: orders.paymentStatus,
          createdAt: orders.createdAt,
        },
      })
      .from(tickets)
      .innerJoin(users, eq(tickets.userId, users.id))
      .innerJoin(orders, eq(tickets.orderId, orders.id))
      .innerJoin(ticketTypes, eq(tickets.ticketTypeId, ticketTypes.id))
      .leftJoin(orderItems, eq(orderItems.ticketId, tickets.id))
      .where(and(eq(tickets.id, ticketId), eq(tickets.eventId, eventId)));

    if (!rows || rows.length === 0 || !rows[0]) {
      return reply.status(404).send({ error: "Attendee ticket not found." });
    }

    const row = rows[0];

    // Fetch check-in history
    const checkInLogs = await db
      .select({
        id: checkIns.id,
        checkInDate: checkIns.checkInDate,
        checkedInAt: checkIns.checkedInAt,
        loggedBy: {
          id: users.id,
          name: users.name,
        },
      })
      .from(checkIns)
      .leftJoin(users, eq(checkIns.loggedByUserId, users.id))
      .where(eq(checkIns.ticketId, ticketId))
      .orderBy(desc(checkIns.checkedInAt));

    const checkedInAt =
      checkInLogs.length > 0 ? checkInLogs[0]!.checkedInAt.toISOString() : null;

    const canViewFinance = await verifyEventPermission(
      eventId,
      user.id,
      "view_payments",
    );
    const attendee = {
      id: row.ticket.id,
      qrCode: row.ticket.qrCode,
      status: row.ticket.status,
      createdAt: row.ticket.createdAt.toISOString(),
      user: row.user,
      ticketType: row.ticketType,
      order: {
        id: row.order.id,
        totalAmount: canViewFinance ? row.order.totalAmount : "0.00",
        paymentStatus: row.order.paymentStatus,
        createdAt: row.order.createdAt.toISOString(),
      },
      checkedInAt,
    };

    return reply.status(200).send({
      attendee,
      checkIns: checkInLogs.map((c) => ({
        id: c.id,
        checkInDate: c.checkInDate,
        checkedInAt: c.checkedInAt.toISOString(),
        loggedBy: c.loggedBy
          ? { id: c.loggedBy.id, name: c.loggedBy.name }
          : null,
      })),
    });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const getAttendeeFormResponses = async (
  request: FastifyRequest<{
    Params: { eventId: string; ticketId: string };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId, ticketId } = request.params;

    const hasAccess = await verifyEventPermission(
      eventId,
      user.id,
      "view_guests",
    );
    if (!hasAccess) {
      return reply
        .status(403)
        .send({ error: "You do not have permission to view form responses." });
    }

    const [boundTicket] = await db
      .select({ id: tickets.id })
      .from(tickets)
      .where(and(eq(tickets.id, ticketId), eq(tickets.eventId, eventId)));
    if (!boundTicket)
      return reply.status(404).send({ error: "Ticket not found." });

    const [formRow] = await db
      .select({ fields: forms.fields })
      .from(forms)
      .where(and(eq(forms.eventId, eventId), eq(forms.type, "registration")));

    const [responseRow] = await db
      .select({ responses: formResponses.responses })
      .from(formResponses)
      .where(
        and(
          eq(formResponses.ticketId, ticketId),
          eq(formResponses.eventId, eventId),
          eq(formResponses.type, "registration"),
        ),
      );

    const formFieldsList = [...(formRow?.fields || [])].sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0),
    );

    const responsesMap = new Map<string, string>();
    for (const r of responseRow?.responses || []) {
      responsesMap.set(r.fieldId, r.responseValue);
    }

    const responses = formFieldsList.map((f) => ({
      fieldId: f.id,
      label: f.label,
      fieldType: f.fieldType,
      value: responsesMap.get(f.id) || "",
    }));

    return reply.status(200).send({
      responses,
    });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const toggleCheckIn = async (
  request: FastifyRequest<{
    Body: { action: "checkin" | "undo" };
    Params: { eventId: string; ticketId: string };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId, ticketId } = request.params;

    const hasAccess = await verifyEventPermission(
      eventId,
      user.id,
      "scan_tickets",
    );
    if (!hasAccess) {
      return reply
        .status(403)
        .send({ error: "You do not have permission to check in attendees." });
    }

    const [ticket] = await db
      .select()
      .from(tickets)
      .where(and(eq(tickets.id, ticketId), eq(tickets.eventId, eventId)));
    return reply.send(
      await changeAdmission(
        eventId,
        ticketId,
        user.id,
        request.body.action === "undo",
      ),
    );
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const cancelTicket = async (
  request: FastifyRequest<{
    Params: { eventId: string; ticketId: string };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId, ticketId } = request.params;

    const hasAccess = await verifyEventPermission(
      eventId,
      user.id,
      "manage_guests",
    );
    if (!hasAccess) {
      return reply
        .status(403)
        .send({ error: "You do not have permission to cancel tickets." });
    }

    const ticketList = await db
      .select()
      .from(tickets)
      .where(and(eq(tickets.id, ticketId), eq(tickets.eventId, eventId)));

    const ticket = ticketList[0];
    if (!ticket) {
      return reply.status(404).send({ error: "Ticket not found." });
    }

    await db.transaction(async (tx) => {
      await lockEvent(tx, eventId);
      await tx
        .update(tickets)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(and(eq(tickets.id, ticketId), eq(tickets.eventId, eventId)));
      await emitEvent(tx, eventId, "registration.changed");
    });

    return reply.status(200).send({
      message: "Ticket cancelled successfully.",
      status: "cancelled",
    });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const manualRegister = async (
  request: FastifyRequest<{
    Params: { eventId: string };
    Body: { name: string; email: string; ticketTypeId: string };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const actor = (request.user as { id: string }).id;
    if (
      !(await verifyEventPermission(
        request.params.eventId,
        actor,
        "manage_guests",
      ))
    )
      return reply.status(403).send({ error: "Permission denied." });
    const email = request.body.email.trim().toLowerCase();
    await db
      .insert(users)
      .values({ email, name: request.body.name, slug: crypto.randomUUID() })
      .onConflictDoNothing();
    const [user] = await db.select().from(users).where(eq(users.email, email));
    const order = await createCheckout(
      {
        eventId: request.params.eventId,
        purchases: [{ ticketTypeId: request.body.ticketTypeId }],
      },
      user!.id,
      commandKey(request.headers["idempotency-key"]),
      true,
    );
    return reply.status(201).send({
      message: "Complimentary registration created.",
      ticket: (await checkoutStatus(order.id, user!.id)).tickets[0],
    });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const exportAttendees = async (
  request: FastifyRequest<{
    Params: { eventId: string };
    Querystring: { format?: "csv" | "json" };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId } = request.params;
    const format = request.query.format || "csv";

    const hasAccess = await verifyEventPermission(
      eventId,
      user.id,
      "view_guests",
    );
    if (!hasAccess) {
      return reply
        .status(403)
        .send({ error: "You do not have permission to export attendees." });
    }

    const rows = await db
      .select({
        ticketId: tickets.id,
        qrCode: tickets.qrCode,
        status: tickets.status,
        createdAt: tickets.createdAt,
        userName: users.name,
        userEmail: users.email,
        ticketTypeName: ticketTypes.name,
        ticketPrice: sql<string>`coalesce(${orderItems.unitPricePaise}::numeric / 100, ${ticketTypes.price})::numeric(10, 2)::text`,
        paymentStatus: orders.paymentStatus,
      })
      .from(tickets)
      .innerJoin(users, eq(tickets.userId, users.id))
      .innerJoin(orders, eq(tickets.orderId, orders.id))
      .innerJoin(ticketTypes, eq(tickets.ticketTypeId, ticketTypes.id))
      .leftJoin(orderItems, eq(orderItems.ticketId, tickets.id))
      .where(eq(tickets.eventId, eventId))
      .orderBy(desc(tickets.createdAt));

    const filename = `attendees_${eventId.slice(0, 8)}_${Date.now()}.${format}`;

    if (format === "json") {
      return reply.status(200).send({
        data: JSON.stringify(rows, null, 2),
        format: "json",
        filename,
      });
    }

    // CSV format
    const headers = [
      "Ticket ID",
      "QR Code",
      "Attendee Name",
      "Attendee Email",
      "Ticket Type",
      "Price",
      "Ticket Status",
      "Payment Status",
      "Registration Date",
    ];

    const escapeCsv = (val: unknown) => {
      const str = String(val ?? "");
      return `"${str.replace(/"/g, '""')}"`;
    };

    const csvLines = [
      headers.join(","),
      ...rows.map((r) =>
        [
          r.ticketId,
          r.qrCode,
          r.userName,
          r.userEmail,
          r.ticketTypeName,
          r.ticketPrice,
          r.status,
          r.paymentStatus,
          r.createdAt.toISOString(),
        ]
          .map(escapeCsv)
          .join(","),
      ),
    ];

    return reply.status(200).send({
      data: csvLines.join("\n"),
      format: "csv",
      filename,
    });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const getEventInsights = async (
  request: FastifyRequest<{ Params: { eventId: string } }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId } = request.params;

    const hasAccess = await verifyEventPermission(
      eventId,
      user.id,
      "view_analytics",
    );
    if (!hasAccess) {
      return reply
        .status(403)
        .send({ error: "You do not have permission to view event insights." });
    }

    const canViewFinance = await verifyEventPermission(
      eventId,
      user.id,
      "view_payments",
    );

    // 1. Event capacity & metadata
    const [event] = await db
      .select({
        capacity: events.capacity,
        customInsightsConfig: events.customInsightsConfig,
      })
      .from(events)
      .where(eq(events.id, eventId));

    const capacity = event?.capacity ?? null;

    // 2. Summary stats
    const [regSummary] = await db
      .select({
        totalRegistrations: sql<number>`count(*) filter (where ${tickets.status} in ('active', 'used', 'pending_approval'))::int`,
        confirmedCount: sql<number>`count(*) filter (where ${tickets.status} in ('active', 'used'))::int`,
        pendingApprovalCount: sql<number>`count(*) filter (where ${tickets.status} = 'pending_approval')::int`,
        cancelledOrDeclinedCount: sql<number>`count(*) filter (where ${tickets.status} in ('cancelled', 'refunded'))::int`,
      })
      .from(tickets)
      .where(eq(tickets.eventId, eventId));

    // Checked-in count from checkIns table for this event
    const [checkedInRes] = await db
      .select({ count: count() })
      .from(checkIns)
      .innerJoin(tickets, eq(checkIns.ticketId, tickets.id))
      .where(and(eq(checkIns.eventId, eventId), eq(tickets.status, "used")));

    const checkedInCount = checkedInRes?.count || 0;
    const confirmedCount = regSummary?.confirmedCount || 0;
    const totalRegistrations = regSummary?.totalRegistrations || 0;
    const pendingApprovalCount = regSummary?.pendingApprovalCount || 0;
    const cancelledOrDeclinedCount = regSummary?.cancelledOrDeclinedCount || 0;

    const checkInRatePercent =
      confirmedCount > 0
        ? Math.round((checkedInCount / confirmedCount) * 100)
        : 0;

    const remainingCapacity =
      capacity !== null ? Math.max(0, capacity - confirmedCount) : null;

    // Revenue calculations (if canViewFinance)
    let netRevenuePaise = 0;
    let totalRefundedPaise = 0;

    if (canViewFinance) {
      const [gross] = await db
        .select({ value: sql<string>`coalesce(sum(${orders.totalPaise}), 0)` })
        .from(orders)
        .where(and(eq(orders.eventId, eventId), isNotNull(orders.paymentId)));

      const [returned] = await db
        .select({
          value: sql<string>`coalesce(sum(${refunds.amountPaise}), 0)`,
        })
        .from(refunds)
        .innerJoin(
          orders,
          and(
            eq(refunds.orderId, orders.id),
            eq(refunds.paymentId, orders.paymentId),
          ),
        )
        .where(
          and(eq(orders.eventId, eventId), eq(refunds.status, "processed")),
        );

      const grossPaise = Number(gross?.value || 0);
      const refundedPaise = Number(returned?.value || 0);
      totalRefundedPaise = refundedPaise;
      netRevenuePaise = Math.max(0, grossPaise - refundedPaise);
    }

    // Coupon orders count
    const [couponRes] = await db
      .select({ count: count() })
      .from(orders)
      .where(
        and(
          eq(orders.eventId, eventId),
          isNotNull(orders.couponId),
          isNotNull(orders.paymentId),
        ),
      );

    const couponOrdersCount = couponRes?.count || 0;

    const summary = {
      totalRegistrations,
      confirmedCount,
      checkedInCount,
      pendingApprovalCount,
      cancelledOrDeclinedCount,
      checkInRatePercent,
      capacity,
      remainingCapacity,
      netRevenuePaise,
      totalRefundedPaise,
      couponOrdersCount,
    };

    // 3. Daily series: registrations and revenue grouped by YYYY-MM-DD
    const dailyRegistrations = await db
      .select({
        date: sql<string>`to_char(date_trunc('day', ${tickets.createdAt}), 'YYYY-MM-DD')`,
        count: count(),
      })
      .from(tickets)
      .where(
        and(
          eq(tickets.eventId, eventId),
          inArray(tickets.status, ["active", "used", "pending_approval"]),
        ),
      )
      .groupBy(sql`date_trunc('day', ${tickets.createdAt})`)
      .orderBy(sql`date_trunc('day', ${tickets.createdAt})`);

    const dailyRevenue = canViewFinance
      ? await db
          .select({
            date: sql<string>`to_char(date_trunc('day', ${orders.createdAt}), 'YYYY-MM-DD')`,
            revenuePaise: sql<number>`coalesce(sum(${orders.totalPaise}), 0)::int`,
          })
          .from(orders)
          .where(and(eq(orders.eventId, eventId), isNotNull(orders.paymentId)))
          .groupBy(sql`date_trunc('day', ${orders.createdAt})`)
          .orderBy(sql`date_trunc('day', ${orders.createdAt})`)
      : [];

    const dateMap = new Map<
      string,
      { registrations: number; revenuePaise: number }
    >();

    for (const item of dailyRegistrations) {
      if (item.date) {
        dateMap.set(item.date, {
          registrations: item.count || 0,
          revenuePaise: 0,
        });
      }
    }

    for (const item of dailyRevenue) {
      if (item.date) {
        const existing = dateMap.get(item.date) || {
          registrations: 0,
          revenuePaise: 0,
        };
        existing.revenuePaise = item.revenuePaise || 0;
        dateMap.set(item.date, existing);
      }
    }

    const sortedDates = Array.from(dateMap.keys()).sort();
    const dailySeries = sortedDates.map((date) => ({
      date,
      registrations: dateMap.get(date)!.registrations,
      revenuePaise: dateMap.get(date)!.revenuePaise,
    }));

    // 4. Hourly check-in velocity (HH:00)
    const hourlyCheckInsResult = await db
      .select({
        hour: sql<string>`to_char(date_trunc('hour', ${checkIns.checkedInAt}), 'HH24:00')`,
        count: count(),
      })
      .from(checkIns)
      .where(eq(checkIns.eventId, eventId))
      .groupBy(
        sql`date_trunc('hour', ${checkIns.checkedInAt}), to_char(date_trunc('hour', ${checkIns.checkedInAt}), 'HH24:00')`,
      )
      .orderBy(sql`date_trunc('hour', ${checkIns.checkedInAt})`);

    const hourlyCheckIns = hourlyCheckInsResult.map((h) => ({
      hour: h.hour,
      count: h.count,
    }));

    // 5. Tier breakdown
    const tiers = await db
      .select({
        id: ticketTypes.id,
        name: ticketTypes.name,
        quantityLimit: ticketTypes.quantityLimit,
        price: ticketTypes.price,
      })
      .from(ticketTypes)
      .where(eq(ticketTypes.eventId, eventId))
      .orderBy(ticketTypes.sortOrder);

    const tierBreakdown = await Promise.all(
      tiers.map(async (t) => {
        const [soldRes] = await db
          .select({ count: count() })
          .from(tickets)
          .where(
            and(
              eq(tickets.eventId, eventId),
              eq(tickets.ticketTypeId, t.id),
              inArray(tickets.status, ["active", "used", "pending_approval"]),
            ),
          );

        const [checkedInRes] = await db
          .select({ count: count() })
          .from(checkIns)
          .innerJoin(tickets, eq(checkIns.ticketId, tickets.id))
          .where(
            and(
              eq(tickets.eventId, eventId),
              eq(tickets.ticketTypeId, t.id),
              eq(tickets.status, "used"),
            ),
          );

        const sold = soldRes?.count || 0;
        const checkedIn = checkedInRes?.count || 0;

        let revenuePaise = 0;
        if (canViewFinance) {
          const [tierRev] = await db
            .select({
              totalPaise: sql<number>`coalesce(sum(${orderItems.totalPaise}), 0)::int`,
            })
            .from(orderItems)
            .innerJoin(tickets, eq(orderItems.ticketId, tickets.id))
            .where(
              and(
                eq(tickets.eventId, eventId),
                eq(tickets.ticketTypeId, t.id),
                inArray(tickets.status, ["active", "used"]),
              ),
            );
          revenuePaise = Number(tierRev?.totalPaise || 0);
          if (revenuePaise === 0 && Number(t.price) > 0) {
            revenuePaise = Math.round(Number(t.price) * 100) * sold;
          }
        }

        return {
          ticketTypeId: t.id,
          name: t.name,
          sold,
          capacity: t.quantityLimit ?? null,
          revenuePaise,
          checkedIn,
        };
      }),
    );

    // 6. Recent activity (last 5 registrations / check-ins)
    const recentRows = await db
      .select({
        id: tickets.id,
        status: tickets.status,
        createdAt: tickets.createdAt,
        userName: users.name,
        userEmail: users.email,
        ticketTypeName: ticketTypes.name,
      })
      .from(tickets)
      .innerJoin(users, eq(tickets.userId, users.id))
      .innerJoin(ticketTypes, eq(tickets.ticketTypeId, ticketTypes.id))
      .where(eq(tickets.eventId, eventId))
      .orderBy(desc(tickets.createdAt))
      .limit(5);

    const recentActivity = recentRows.map((r) => ({
      id: r.id,
      attendeeName: r.userName,
      attendeeEmail: r.userEmail,
      ticketTypeName: r.ticketTypeName,
      status: r.status,
      timestamp: r.createdAt.toISOString(),
    }));

    // 7. Form Field Analytics & Response Aggregation
    const [formRow] = await db
      .select({ fields: forms.fields })
      .from(forms)
      .where(and(eq(forms.eventId, eventId), eq(forms.type, "registration")));

    const eventFormFields = [...(formRow?.fields || [])]
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map((f) => ({
        id: f.id,
        name: f.name,
        label: f.label,
        fieldType: f.fieldType,
        sortOrder: f.sortOrder ?? 0,
      }));

    const ticketRows = await db
      .select({
        ticketId: tickets.id,
        ticketTypeId: tickets.ticketTypeId,
        ticketStatus: tickets.status,
      })
      .from(tickets)
      .where(
        and(
          eq(tickets.eventId, eventId),
          inArray(tickets.status, ["active", "used", "pending_approval"]),
        ),
      );

    const formResponseRows = await db
      .select({
        ticketId: formResponses.ticketId,
        responses: formResponses.responses,
      })
      .from(formResponses)
      .where(
        and(
          eq(formResponses.eventId, eventId),
          eq(formResponses.type, "registration"),
        ),
      );

    const responsesByTicket = new Map<string, TicketFormResponseItem[]>();
    for (const row of formResponseRows) {
      if (!row.ticketId) continue;
      const existing = responsesByTicket.get(row.ticketId) || [];
      existing.push(...(row.responses || []));
      responsesByTicket.set(row.ticketId, existing);
    }

    const formResponsesRaw: Array<{
      fieldId: string;
      ticketId: string;
      ticketTypeId: string;
      ticketStatus: string;
      responseValue: string;
    }> = [];

    for (const t of ticketRows) {
      for (const resp of responsesByTicket.get(t.ticketId) || []) {
        formResponsesRaw.push({
          fieldId: resp.fieldId,
          ticketId: t.ticketId,
          ticketTypeId: t.ticketTypeId,
          ticketStatus: t.ticketStatus,
          responseValue: resp.responseValue,
        });
      }
    }

    const checkedInTicketRows = await db
      .select({ ticketId: checkIns.ticketId })
      .from(checkIns)
      .where(eq(checkIns.eventId, eventId));
    const checkedInTicketIds = new Set(
      checkedInTicketRows.map((c) => c.ticketId),
    );

    const unpackValues = (
      raw: string | null | undefined,
      fieldType: string,
    ): string[] => {
      if (!raw) return [];
      const trimmed = raw.trim();
      if (!trimmed) return [];

      if (
        fieldType === "multi_select" ||
        fieldType === "checkbox" ||
        (trimmed.startsWith("[") && trimmed.endsWith("]"))
      ) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) {
            return parsed
              .map((item) => String(item).trim())
              .filter((item) => item.length > 0);
          }
        } catch {
          if (trimmed.includes(",")) {
            return trimmed
              .split(",")
              .map((v) => v.trim())
              .filter((v) => v.length > 0);
          }
        }
      }
      return [trimmed];
    };

    const responsesByField = new Map<
      string,
      Array<{
        ticketId: string;
        ticketTypeId: string;
        isCheckedIn: boolean;
        status: string;
        values: string[];
        numericValue: number | null;
      }>
    >();

    for (const r of formResponsesRaw) {
      const isCheckedIn =
        checkedInTicketIds.has(r.ticketId) || r.ticketStatus === "used";
      const fieldDef = eventFormFields.find((f) => f.id === r.fieldId);
      const fieldType = fieldDef?.fieldType || "text";
      const values = unpackValues(r.responseValue, fieldType);

      let numericValue: number | null = null;
      if (fieldType === "rating" || fieldType === "number") {
        const parsedNum = parseFloat(r.responseValue || "");
        if (!isNaN(parsedNum)) {
          numericValue = parsedNum;
        }
      }

      const list = responsesByField.get(r.fieldId) || [];
      list.push({
        ticketId: r.ticketId,
        ticketTypeId: r.ticketTypeId,
        isCheckedIn,
        status: r.ticketStatus,
        values,
        numericValue,
      });
      responsesByField.set(r.fieldId, list);
    }

    const formFieldAnalytics = eventFormFields.map((field) => {
      const rawResponses = responsesByField.get(field.id) || [];
      const valueCountMap = new Map<string, number>();
      let numericSum = 0;
      let numericCount = 0;

      for (const resp of rawResponses) {
        for (const val of resp.values) {
          valueCountMap.set(val, (valueCountMap.get(val) || 0) + 1);
        }
        if (resp.numericValue !== null && resp.numericValue !== undefined) {
          numericSum += resp.numericValue;
          numericCount += 1;
        }
      }

      const totalResponses = rawResponses.length;
      const distribution = Array.from(valueCountMap.entries())
        .map(([value, count]) => ({
          value,
          count,
          percentage:
            totalResponses > 0 ? Math.round((count / totalResponses) * 100) : 0,
        }))
        .sort((a, b) => b.count - a.count);

      const averageNumeric =
        numericCount > 0
          ? Math.round((numericSum / numericCount) * 10) / 10
          : null;

      return {
        fieldId: field.id,
        label: field.label,
        fieldType: field.fieldType,
        totalResponses,
        distribution,
        averageNumeric,
        rawResponses,
      };
    });

    return reply.status(200).send({
      summary,
      dailySeries,
      hourlyCheckIns,
      tierBreakdown,
      recentActivity,
      customInsightsConfig: event?.customInsightsConfig || [],
      formFieldAnalytics,
    });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const updateCustomInsights = async (
  request: FastifyRequest<{
    Params: { eventId: string };
    Body: { widgets: CustomInsightWidget[] };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId } = request.params;

    const hasAnalyticsAccess = await verifyEventPermission(
      eventId,
      user.id,
      "view_analytics",
    );
    const hasSettingsAccess = await verifyEventPermission(
      eventId,
      user.id,
      "manage_settings",
    );

    if (!hasAnalyticsAccess && !hasSettingsAccess) {
      return reply.status(403).send({
        error: "You do not have permission to manage custom insights.",
      });
    }

    const [event] = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.id, eventId));

    if (!event) {
      return reply.status(404).send({ error: "Event not found." });
    }

    const widgets = request.body.widgets || [];

    await db
      .update(events)
      .set({
        customInsightsConfig: widgets,
        updatedAt: new Date(),
      })
      .where(eq(events.id, eventId));

    return reply.status(200).send({
      message: "Custom insights saved successfully.",
      customInsightsConfig: widgets,
    });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};
