import {
  getMailConfig,
  type CompiledMailConfig,
  type CompiledProvider,
} from "./define";
import { mailQuota, type MailQuota } from "./quota";
import type { MailMessage } from "./types";

export type RouteOutcome =
  /** A provider accepted the message. */
  | { kind: "sent"; providerId: string; providerMessageId?: string }
  /** Every provider is full. Try again at `runAfter`, when the first window resets. */
  | { kind: "deferred"; runAfter: Date }
  /** Nothing was sent and at least one provider failed. Trying again later may work. */
  | { kind: "retry"; error: string }
  /** The message itself was refused. Do not try again. */
  | { kind: "rejected"; providerId: string; error: string }
  /** The message may have been sent. Do not send it again automatically. */
  | { kind: "uncertain"; providerId: string; error: string };

export interface PlatformRouter {
  send(message: MailMessage): Promise<RouteOutcome>;
}

export interface RouterDeps {
  providers: readonly CompiledProvider[];
  quota: MailQuota;
  now?: () => Date;
}

/** When the soonest window of this provider starts again. */
function soonestReset(provider: CompiledProvider, now: Date): Date | null {
  let soonest: Date | null = null;
  for (const entry of provider.limits) {
    const reset = entry.nextReset(now);
    if (!soonest || reset < soonest) soonest = reset;
  }
  return soonest;
}

/**
 * Walks the providers in order and stops at the first one that sends. A
 * provider that is full or failing is skipped. Only a refused or an uncertain
 * message ends the walk early, because another provider cannot fix those.
 */
export function createRouter(deps: RouterDeps): PlatformRouter {
  const { providers, quota } = deps;
  const clock = deps.now ?? (() => new Date());

  return {
    async send(message) {
      const state: { deferredUntil: Date | null; firstFailure: string | null } =
        {
          deferredUntil: null,
          firstFailure: null,
        };

      const deferUntil = (provider: CompiledProvider, now: Date) => {
        const reset = soonestReset(provider, now);
        if (reset && (!state.deferredUntil || reset < state.deferredUntil)) {
          state.deferredUntil = reset;
        }
      };

      for (const provider of providers) {
        const now = clock();
        if (!(await quota.reserve(provider, now))) {
          deferUntil(provider, now);
          continue;
        }

        const result = await provider.send(message);
        switch (result.status) {
          case "sent":
            return {
              kind: "sent",
              providerId: provider.id,
              providerMessageId: result.providerMessageId,
            };
          case "quota_exhausted":
            await quota.markExhausted(provider, now);
            deferUntil(provider, now);
            break;
          case "provider_error":
            await quota.refund(provider, now);
            state.firstFailure ??= `${provider.id}: ${result.error}`;
            break;
          case "rejected":
            await quota.refund(provider, now);
            return {
              kind: "rejected",
              providerId: provider.id,
              error: result.error,
            };
          case "uncertain":
            return {
              kind: "uncertain",
              providerId: provider.id,
              error: result.error,
            };
        }
      }

      if (state.firstFailure)
        return { kind: "retry", error: state.firstFailure };
      if (state.deferredUntil) {
        return { kind: "deferred", runAfter: state.deferredUntil };
      }
      return { kind: "retry", error: "No mail provider is available." };
    },
  };
}

let platformRouter: {
  config: CompiledMailConfig;
  router: PlatformRouter;
} | null = null;

/** Sends through the providers listed in `mail.config.ts`. */
export function sendViaPlatform(message: MailMessage): Promise<RouteOutcome> {
  const config = getMailConfig();
  if (platformRouter?.config !== config) {
    platformRouter = {
      config,
      router: createRouter({ providers: config.providers, quota: mailQuota }),
    };
  }
  return platformRouter.router.send(message);
}
