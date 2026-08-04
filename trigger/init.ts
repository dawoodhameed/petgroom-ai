import { connectToDatabase } from "@petgroom/db";
import { loadPlatformConfig, rootLogger, initTelemetry } from "@petgroom/shared";

const config = loadPlatformConfig();
initTelemetry(
  `${config.OTEL_SERVICE_NAME}-worker`,
  config.WORKER_OTEL_ENDPOINT,
  config.LANGFUSE_BASE_URL && config.LANGFUSE_PUBLIC_KEY && config.LANGFUSE_SECRET_KEY
    ? { baseUrl: config.LANGFUSE_BASE_URL, publicKey: config.LANGFUSE_PUBLIC_KEY, secretKey: config.LANGFUSE_SECRET_KEY }
    : undefined,
);
await connectToDatabase(config.MONGODB_URI);
rootLogger.info("trigger.dev worker connected to MongoDB");
