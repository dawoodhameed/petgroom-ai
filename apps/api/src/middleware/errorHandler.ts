import type { Request, Response, NextFunction } from "express";
import { isAppError, rootLogger } from "@petgroom/shared";

/**
 * Last middleware in the chain. AppError subclasses carry their own
 * httpStatus/code/retryable — translated verbatim so API consumers (and the
 * Trigger.dev tasks that call this same logic in-process) see one consistent
 * error shape. Anything else is an unexpected bug: logged with full detail,
 * returned to the client as an opaque 500 (never leak internals).
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (isAppError(err)) {
    rootLogger.warn({ err, code: err.code }, "request failed with a known application error");
    res.status(err.httpStatus).json({
      error: { code: err.code, message: err.message, retryable: err.retryable, details: err.details },
    });
    return;
  }

  rootLogger.error({ err }, "request failed with an unexpected error");
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred", retryable: false } });
}
