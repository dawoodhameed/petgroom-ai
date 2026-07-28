export type ErrorCode =
  | "VALIDATION_FAILED"
  | "NOT_FOUND"
  | "DUPLICATE_ENTITY"
  | "EXTERNAL_SERVICE_ERROR"
  | "IDEMPOTENCY_CONFLICT"
  | "AGENT_OUTPUT_INVALID"
  | "TENANT_NOT_FOUND"
  | "TENANT_INACTIVE"
  | "UNAUTHORIZED"
  | "INTERNAL_ERROR";

export interface AppErrorOptions {
  code: ErrorCode;
  message: string;
  httpStatus?: number;
  /** True when retrying the same operation might succeed (network blips, 5xx from a provider, ...) */
  retryable?: boolean;
  cause?: unknown;
  details?: Record<string, unknown>;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: number;
  readonly retryable: boolean;
  readonly details?: Record<string, unknown>;
  readonly isOperational = true;

  constructor(options: AppErrorOptions) {
    super(options.message, { cause: options.cause });
    this.name = "AppError";
    this.code = options.code;
    this.httpStatus = options.httpStatus ?? 500;
    this.retryable = options.retryable ?? false;
    this.details = options.details;
    Error.captureStackTrace?.(this, AppError);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super({ code: "VALIDATION_FAILED", message, httpStatus: 400, retryable: false, details });
    this.name = "ValidationError";
  }
}

export class NotFoundError extends AppError {
  constructor(entityType: string, entityId: string) {
    super({
      code: "NOT_FOUND",
      message: `${entityType} not found: ${entityId}`,
      httpStatus: 404,
      retryable: false,
    });
    this.name = "NotFoundError";
  }
}

export class DuplicateEntityError extends AppError {
  constructor(entityType: string, key: string) {
    super({
      code: "DUPLICATE_ENTITY",
      message: `${entityType} already exists for key: ${key}`,
      httpStatus: 409,
      retryable: false,
    });
    this.name = "DuplicateEntityError";
  }
}

/** Thrown by tools when a downstream provider (HubSpot, Vapi, Stripe, ...) errors. */
export class ExternalServiceError extends AppError {
  readonly provider: string;
  constructor(provider: string, message: string, options?: { retryable?: boolean; cause?: unknown }) {
    super({
      code: "EXTERNAL_SERVICE_ERROR",
      message: `[${provider}] ${message}`,
      httpStatus: 502,
      retryable: options?.retryable ?? true,
      cause: options?.cause,
    });
    this.name = "ExternalServiceError";
    this.provider = provider;
  }
}

export class IdempotencyConflictError extends AppError {
  constructor(idempotencyKey: string) {
    super({
      code: "IDEMPOTENCY_CONFLICT",
      message: `Operation already processed under idempotency key: ${idempotencyKey}`,
      httpStatus: 409,
      retryable: false,
    });
    this.name = "IdempotencyConflictError";
  }
}

/** Thrown when an agent's final tool call doesn't validate against its declared output schema. */
export class AgentOutputInvalidError extends AppError {
  constructor(agentName: string, zodIssues: unknown) {
    super({
      code: "AGENT_OUTPUT_INVALID",
      message: `${agentName} agent produced an output that failed schema validation`,
      httpStatus: 500,
      retryable: true,
      details: { zodIssues },
    });
    this.name = "AgentOutputInvalidError";
  }
}

export class TenantNotFoundError extends AppError {
  constructor(tenantId: string) {
    super({ code: "TENANT_NOT_FOUND", message: `Tenant not found: ${tenantId}`, httpStatus: 404 });
    this.name = "TenantNotFoundError";
  }
}

export class TenantInactiveError extends AppError {
  constructor(tenantId: string) {
    super({ code: "TENANT_INACTIVE", message: `Tenant is inactive: ${tenantId}`, httpStatus: 403 });
    this.name = "TenantInactiveError";
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}
