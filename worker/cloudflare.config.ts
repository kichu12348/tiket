import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "tiket-worker",
    compatibilityDate: "2026-10-06",
    entrypoint,
    // Every 15 minutes. The Workers free plan allows 5 cron triggers per
    // account and 100,000 requests a day; this uses 96 requests a day.
    triggers: [triggers.scheduled({ schedule: "*/15 * * * *" })],
    env: {
      // Both values are secrets so no environment-specific value lives in this file.
      // Local values come from .dev.vars (see .dev.vars.example).
      // URL of the backend route, e.g. https://api.example.com/api/internal/sweep
      SWEEP_URL: bindings.secret(),
      // Must equal CRON_SECRET in the backend's environment.
      CRON_SECRET: bindings.secret(),
    },
  },
});
