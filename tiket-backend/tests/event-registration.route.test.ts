import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { buildApp } from "../src/app";
import * as registrationService from "../src/services/registration-info.service";
import { HttpError } from "../src/utils/errors";

describe("GET /api/tickets/event/:eventId/registration", () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-for-unit";
  const app = buildApp();
  const userId = randomUUID();
  const eventId = randomUUID();
  const url = (id: string) => `/api/tickets/event/${id}/registration`;
  const spies: Array<{ mockRestore: () => void }> = [];

  afterEach(() => {
    for (const spy of spies.splice(0)) spy.mockRestore();
  });

  function authHeader(id: string) {
    return { authorization: `Bearer ${app.jwt.sign({ id })}` };
  }

  test("401 without a login token", async () => {
    const res = await app.inject({ method: "GET", url: url(eventId) });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: "Unauthorized" });
  });

  test("400 when the event id is not a uuid", async () => {
    const res = await app.inject({
      method: "GET",
      url: url("not-a-uuid"),
      headers: authHeader(userId),
    });
    expect(res.statusCode).toBe(400);
  });

  test("404 when the user holds nothing for the event", async () => {
    spies.push(
      spyOn(registrationService, "getEventRegistration").mockResolvedValue(null),
    );
    const res = await app.inject({
      method: "GET",
      url: url(eventId),
      headers: authHeader(userId),
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: "You are not registered for this event.",
    });
  });

  test("404 for an unknown event", async () => {
    spies.push(
      spyOn(registrationService, "getEventRegistration").mockRejectedValue(
        new HttpError(404, "Event not found."),
      ),
    );
    const res = await app.inject({
      method: "GET",
      url: url(eventId),
      headers: authHeader(userId),
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: "Event not found." });
  });

  test("looks up the registration for the token's user, not a client value", async () => {
    const lookup = spyOn(
      registrationService,
      "getEventRegistration",
    ).mockResolvedValue({
      eventId,
      status: "confirmed",
      location: { type: "online", details: null },
      tickets: [],
      orders: [],
    });
    spies.push(lookup);
    const res = await app.inject({
      method: "GET",
      url: url(eventId),
      headers: authHeader(userId),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("confirmed");
    expect(lookup).toHaveBeenCalledWith(eventId, userId);
  });
});
