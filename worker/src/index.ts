import { Hono } from "hono";
import { triggerSweep } from "./sweep";

const app = new Hono<{ Bindings: Env }>();

app.get("/", (c) => {
  return c.text("tiket sweep cron");
});

export default {
  fetch: app.fetch,
  // Runs on the schedule declared in cloudflare.config.ts.
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ) {
    ctx.waitUntil(triggerSweep(env));
  },
} satisfies ExportedHandler<Env>;
