import { startWorkers } from "./services/workers.service";
import { buildApp } from "./app";
import { connectRedis, closeRedisClient } from "./utils";
import { compileMailConfig, installMailConfig } from "./mail/define";
import mailConfig from "./mail/mail.config";

// Checked once here. A mistake in the mail config stops the server before it
// takes requests, instead of failing the first email.
try {
  const compiled = compileMailConfig(mailConfig);
  installMailConfig(compiled);
  console.log(
    `[mail] providers: ${compiled.providers.map((provider) => provider.id).join(", ")}`,
  );
} catch (error) {
  console.error(
    `[mail] ${error instanceof Error ? error.message : "Invalid mail config."}`,
  );
  process.exit(1);
}

const app = buildApp();

startWorkers(app);

app.get("/health", () => {
  return { status: "ok", timestamp: new Date().toISOString() };
});

const start = async () => {
  await connectRedis();
  await app.listen({
    port: Number(process.env.PORT || 3000),
    host: process.env.HOST || "0.0.0.0",
  });
};

const graceFullShutdown = async () => {
  await app.close();
  closeRedisClient();
  process.exit(0);
};

process.on("SIGTERM", graceFullShutdown);
process.on("SIGINT", graceFullShutdown);

start();
