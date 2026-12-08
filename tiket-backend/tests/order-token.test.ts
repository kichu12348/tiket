import { beforeAll, describe, expect, test } from "bun:test";
import { signOrderToken, verifyOrderToken } from "../src/utils/order-token";

beforeAll(() => {
  process.env.JWT_SECRET ??= "test-jwt-secret";
});

describe("order token", () => {
  const claims = { userId: "user-1", orderId: "order-1" };

  test("round-trips its claims", () => {
    expect(verifyOrderToken(signOrderToken(claims))).toEqual(claims);
  });

  test("rejects expired, tampered and malformed tokens", () => {
    const now = Date.now();
    const token = signOrderToken(claims, now);
    expect(verifyOrderToken(token, now + 2 * 60 * 60 * 1000)).toBeNull();
    const [data, signature] = token.split(".") as [string, string];
    const forged = Buffer.from(
      JSON.stringify({ u: "someone-else", o: "order-1", e: now + 60_000 }),
    ).toString("base64url");
    expect(verifyOrderToken(`${forged}.${signature}`)).toBeNull();
    expect(verifyOrderToken(`${data}.bad`)).toBeNull();
    expect(verifyOrderToken("not-a-token")).toBeNull();
    expect(verifyOrderToken("")).toBeNull();
  });

  test("is not accepted as anything but an order token", () => {
    // A login JWT has three dot-separated parts and must never validate here.
    expect(verifyOrderToken("aaa.bbb.ccc")).toBeNull();
  });
});
