import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { acquireLock } from "../services/redis-lock.service";
import { runSweep } from "../services/sweep.service";

/** The sweep must finish inside this window or another one may start. */
export const SWEEP_LOCK_TTL_MS = 15 * 60_000;
export const SWEEP_LOCK_KEY = "lock:sweep";

/** Compares digests, so neither the value nor its length leaks through timing. */
export function isAuthorizedSweep(
  header: string | undefined,
  secret: string,
): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(
    digest(header ?? ""),
    digest(`Bearer ${secret}`),
  );
}

export async function handleSweep(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return reply.code(503).send({ error: "Sweep is not configured." });
  if (!isAuthorizedSweep(request.headers.authorization, secret))
    return reply.code(401).send({ error: "Unauthorized." });

  const lock = await acquireLock(SWEEP_LOCK_KEY, SWEEP_LOCK_TTL_MS);
  if (!lock.acquired)
    return reply.code(409).send({ error: "A sweep is already running." });

  // Answer right away so the caller never waits on, or times out during, the sweep.
  void runSweep()
    .then((summary) => {
      request.log.info({ sweep: summary }, "sweep finished");
      if (summary.reconcile.recovered > 0)
        request.log.warn(
          { recovered: summary.reconcile.recovered },
          "payments recovered by reconcile; check Razorpay webhook delivery",
        );
    })
    .catch((error: unknown) => request.log.error({ err: error }, "sweep failed"))
    .finally(() => lock.release());
  return reply.code(202).send({ status: "accepted" });
}
