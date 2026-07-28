import {
  TenantRepository,
  CustomerRepository,
  BookingRepository,
  GroomerRepository,
  WorkflowRunRepository,
  AuditLogRepository,
} from "@petgroom/db";
import { config } from "./config/index.js";

/**
 * Minimal manual composition root — every repository is a singleton with no
 * per-request state (Mongoose models are themselves connection-bound
 * singletons), so constructing them once at boot and injecting the instances
 * into routes/middleware is simpler than a DI framework at this scale.
 */
export const tenantRepository = new TenantRepository(config.TENANT_SECRETS_ENCRYPTION_KEY);
export const customerRepository = new CustomerRepository();
export const bookingRepository = new BookingRepository();
export const groomerRepository = new GroomerRepository();
export const workflowRunRepository = new WorkflowRunRepository();
export const auditLogRepository = new AuditLogRepository();
