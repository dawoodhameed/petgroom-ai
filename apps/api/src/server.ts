import { connectToDatabase } from "@petgroom/db";
import { rootLogger, initTelemetry, shutdownTelemetry } from "@petgroom/shared";
import { config } from "./config/index.js";
import { createApp } from "./app.js";

initTelemetry(config.OTEL_SERVICE_NAME);

async function main(): Promise<void> {
  await connectToDatabase(config.MONGODB_URI);

  const app = createApp();
  const server = app.listen(config.PORT, () => {
    rootLogger.info({ port: config.PORT, env: config.NODE_ENV }, "petgroom-ai API listening");
  });

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => {
      server.close(async () => {
        await shutdownTelemetry();
        process.exit(0);
      });
    });
  }
}

main().catch((err) => {
  rootLogger.fatal({ err }, "failed to start API server");
  process.exit(1);
});
