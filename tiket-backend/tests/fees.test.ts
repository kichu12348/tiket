import { afterEach, describe, expect, test } from "bun:test";
import Fastify from "fastify";
import {
  getEventByIdSchema,
  getEventBySlugSchema,
} from "../src/_schemas/event.schema";
import {
  defaultEventFeeBps,
  eventFeePercents,
  gatewayFeePaise,
} from "../src/services/fees.service";
import { pricingPolicy } from "../src/services/pricing.service";

const original = {
  platform: process.env.PLATFORM_FEE_BPS,
  gateway: process.env.GATEWAY_FEE_BPS,
};

afterEach(() => {
  if (original.platform === undefined) delete process.env.PLATFORM_FEE_BPS;
  else process.env.PLATFORM_FEE_BPS = original.platform;
  if (original.gateway === undefined) delete process.env.GATEWAY_FEE_BPS;
  else process.env.GATEWAY_FEE_BPS = original.gateway;
});

describe("fees.service", () => {
  test("reads both default rates from env", () => {
    process.env.PLATFORM_FEE_BPS = "450";
    process.env.GATEWAY_FEE_BPS = "270";
    expect(defaultEventFeeBps()).toEqual({
      platformFeeBps: 450,
      gatewayFeeBps: 270,
    });
  });

  test("falls back to 4% platform and 2% gateway when unset", () => {
    delete process.env.PLATFORM_FEE_BPS;
    delete process.env.GATEWAY_FEE_BPS;
    expect(defaultEventFeeBps()).toEqual({
      platformFeeBps: 400,
      gatewayFeeBps: 200,
    });
  });

  test("rejects malformed or out-of-range env values", () => {
    process.env.GATEWAY_FEE_BPS = "abc";
    expect(() => defaultEventFeeBps()).toThrow("Invalid GATEWAY_FEE_BPS");
    process.env.GATEWAY_FEE_BPS = "10001";
    expect(() => defaultEventFeeBps()).toThrow("Invalid GATEWAY_FEE_BPS");
    process.env.GATEWAY_FEE_BPS = "2.5";
    expect(() => defaultEventFeeBps()).toThrow("Invalid GATEWAY_FEE_BPS");
    process.env.GATEWAY_FEE_BPS = "200";
    process.env.PLATFORM_FEE_BPS = "-1";
    expect(() => defaultEventFeeBps()).toThrow("Invalid PLATFORM_FEE_BPS");
  });

  test("converts bps to percent numbers", () => {
    expect(
      eventFeePercents({ platformFeeBps: 400, gatewayFeeBps: 270 }),
    ).toEqual({ platformFeePercent: 4, gatewayFeePercent: 2.7 });
  });

  test("gatewayFeePaise rounds and ignores missing rates", () => {
    expect(gatewayFeePaise(100000, 236)).toBe(2360);
    expect(gatewayFeePaise(333, 270)).toBe(9);
    expect(gatewayFeePaise(100000, undefined)).toBe(0);
    expect(gatewayFeePaise(0, 200)).toBe(0);
  });

  test("pricingPolicy snapshots the gateway rate only when given", () => {
    expect(pricingPolicy(400, 270).gatewayFeeBps).toBe(270);
    expect("gatewayFeeBps" in pricingPolicy(400)).toBe(false);
  });
});

describe("event response schemas", () => {
  const event = {
    id: "evt-1",
    title: "Launch",
    platformFeeBps: 400,
    gatewayFeeBps: 270,
    slug: "abc",
  };
  const fees = { platformFeePercent: 4, gatewayFeePercent: 2.7 };

  async function respond(schema: object, body: object) {
    const app = Fastify();
    app.get("/e/:id/:slug", schema, async () => body);
    const res = await app.inject({ method: "GET", url: "/e/1/abc" });
    await app.close();
    return res.json() as Record<string, unknown>;
  }

  test("GET /events/:id serializes the fees percents and hides raw gatewayFeeBps", async () => {
    const body = await respond(getEventByIdSchema, { ...event, fees });
    expect(body.fees).toEqual(fees);
    expect(body.gatewayFeeBps).toBeUndefined();
  });

  test("slug responses do not carry fees", async () => {
    const body = await respond(getEventBySlugSchema, { ...event, fees });
    expect(body.fees).toBeUndefined();
  });
});