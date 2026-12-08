import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyRequest } from "fastify";
import { HttpError } from "./errors";

export const ORDER_TOKEN_HEADER = "x-order-token";
const ORDER_TOKEN_TTL_MS = 60 * 60 * 1000;

interface OrderTokenClaims {
  userId: string;
  orderId: string;
}

function secret(): string {
  const base = process.env.JWT_SECRET;
  if (!base) throw new Error("JWT_SECRET is required");
  // Domain separation: this key never validates a login JWT, and a login JWT
  // never validates here.
  return `order-token:${base}`;
}

function sign(data: string): string {
  return createHmac("sha256", secret()).update(data).digest("base64url");
}

/**
 * A short-lived token that lets a guest (no login) follow ONE order: read its
 * status, verify its payment and cancel its hold. It is not a login session.
 */
export function signOrderToken(
  claims: OrderTokenClaims,
  now = Date.now(),
): string {
  const data = Buffer.from(
    JSON.stringify({ u: claims.userId, o: claims.orderId, e: now + ORDER_TOKEN_TTL_MS }),
  ).toString("base64url");
  return `${data}.${sign(data)}`;
}

export function verifyOrderToken(
  token: string,
  now = Date.now(),
): OrderTokenClaims | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, signature] = parts as [string, string];
  const expected = sign(data);
  if (
    signature.length !== expected.length ||
    !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  )
    return null;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8"),
    );
    if (!parsed || typeof parsed !== "object") return null;
    const { u, o, e } = parsed as Record<string, unknown>;
    if (
      typeof u !== "string" ||
      typeof o !== "string" ||
      typeof e !== "number" ||
      e <= now
    )
      return null;
    return { userId: u, orderId: o };
  } catch {
    return null;
  }
}

/**
 * Who is acting on an order: the guest holding its order token, or the logged
 * in buyer. A token only ever works for the order it was issued for. Token
 * failures answer 403 (never 401) so the client does not log the visitor out.
 */
export async function resolveOrderUserId(
  request: FastifyRequest,
  orderRef: string,
): Promise<string> {
  const header = request.headers[ORDER_TOKEN_HEADER];
  if (typeof header === "string" && header) {
    const claims = verifyOrderToken(header);
    if (!claims || claims.orderId !== orderRef)
      throw new HttpError(403, "This order link is invalid or has expired.");
    return claims.userId;
  }
  await request.jwtVerify();
  return (request.user as { id: string }).id;
}
