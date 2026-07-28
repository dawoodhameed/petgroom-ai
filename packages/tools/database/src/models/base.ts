import mongoose, { Schema, model, type Document, type Model } from "mongoose";

/** Every tenant-owned collection carries this — enforced at the schema level, not just by convention. */
export interface TenantScoped {
  tenantId: string;
}

export const tenantScopedSchemaFields = {
  tenantId: { type: String, required: true, index: true },
} as const;

/**
 * Applies the conventions every collection in this platform follows:
 * createdAt/updatedAt timestamps, and a toJSON transform that swaps Mongo's
 * `_id`/`__v` for a plain `id` string — so repositories can hand agents and
 * controllers a DTO (see packages/shared/src/types/domain.ts) without a
 * separate mapping step for the common fields.
 */
export function applyBaseSchemaConventions(schema: Schema): void {
  schema.set("timestamps", true);
  schema.set("toJSON", {
    virtuals: true,
    transform: (_doc, ret: Record<string, unknown>) => {
      ret.id = String(ret._id);
      delete ret._id;
      delete ret.__v;
      return ret;
    },
  });
}

export type WithMongoDocument<T> = T & Document;

/**
 * Registers (or reuses, on hot-reload/test-suite re-imports) a model without
 * producing a `Model<any> | Model<T>` union. Plain `models[name] || model<T>(...)`
 * type-checks but every subsequent `.find()/.create()/.updateOne()` call fails
 * with "This expression is not callable" — a union of two differently-
 * parameterized overloaded function types isn't uniformly callable — so this
 * cast is required, not optional style.
 */
export function getOrCreateModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T>) || model<T>(name, schema);
}
