import type { Request, Response, NextFunction } from "express";
import { ValidationError, TenantInactiveError, runWithTenantContext, type TenantContext } from "@petgroom/shared";
import { tenantRepository } from "../container.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      tenant: TenantContext;
    }
  }
}

/**
 * Resolves the tenant for every request under /api/* from the `x-tenant-id`
 * header, loads its decrypted TenantContext, and binds it both onto `req`
 * (explicit, easy to unit test) and into the AsyncLocalStorage-backed
 * tenant context (see @petgroom/shared tenant/context.ts) so the request
 * logger and OTel spans for this request are auto-tagged with tenantId
 * without every downstream call threading it through by hand.
 */
export async function tenantContextMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const tenantId = req.header("x-tenant-id");
  if (!tenantId) {
    next(new ValidationError("Missing required x-tenant-id header"));
    return;
  }

  try {
    const tenant = await tenantRepository.getTenantContext(tenantId);
    if (!tenant.isActive) {
      next(new TenantInactiveError(tenantId));
      return;
    }
    req.tenant = tenant;
    runWithTenantContext(tenant, () => next());
  } catch (err) {
    next(err);
  }
}
