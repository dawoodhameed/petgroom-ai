import { connectToDatabase } from "@petgroom/db";
import { loadPlatformConfig, rootLogger, initTelemetry } from "@petgroom/shared";

const config = loadPlatformConfig();
initTelemetry(`${config.OTEL_SERVICE_NAME}-worker`, config.WORKER_OTEL_ENDPOINT);
await connectToDatabase(config.MONGODB_URI);
rootLogger.info("trigger.dev worker connected to MongoDB");
