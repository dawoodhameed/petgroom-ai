import express, { type Express } from "express";
import helmet from "helmet";
import cors from "cors";
import { pinoHttp } from "pino-http";
import { rootLogger } from "@petgroom/shared";
import { healthRouter } from "./routes/health.routes.js";
import { bookingRouter } from "./routes/booking.routes.js";
import { vapiRouter } from "./routes/vapi.routes.js";
import { tenantContextMiddleware } from "./middleware/tenantContext.js";
import { errorHandler } from "./middleware/errorHandler.js";

export function createApp(): Express {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(express.json());
  app.use(pinoHttp({ logger: rootLogger }));

  // Public — no tenant resolution required. Vapi doesn't send our x-tenant-id header;
  // tenantId is recovered from the call's metadata instead (see vapi.routes.ts).
  app.use(healthRouter);
  app.use("/webhooks/vapi", vapiRouter);

  // Every tenant-scoped route lives under here. Vapi/Stripe webhooks are
  // added in M3 once the Voice/Payment agents exist to actually handle them.
  const v1 = express.Router();
  v1.use(tenantContextMiddleware);
  v1.use("/bookings", bookingRouter);
  app.use("/api/v1", v1);

  app.use(errorHandler);

  return app;
}
