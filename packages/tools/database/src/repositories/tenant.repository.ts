import type { AnyKeys, FilterQuery, UpdateQuery } from "mongoose";
import type { TenantContext, TenantIntegrationCredentials } from "@petgroom/shared";
import { NotFoundError } from "@petgroom/shared";
import { TenantModel, type TenantAttrs, type TenantDoc } from "../models/Tenant.js";
import { encryptTenantCredentials, decryptTenantCredentials } from "../crypto/tenantSecrets.js";

export interface CreateTenantInput {
  businessName: string;
  verticalType: TenantContext["verticalType"];
  timezone: string;
  currency: string;
  serviceArea: TenantContext["serviceArea"];
  workingHours: TenantContext["workingHours"];
  serviceCatalog: TenantContext["serviceCatalog"];
  agentPromptOverrides: TenantContext["agentPromptOverrides"];
  maxProviderDailyCapacity: number;
  credentials: TenantIntegrationCredentials;
}

/**
 * The only place in the codebase that touches encryptedCredentials directly.
 * Every caller — Express tenant-context middleware, Trigger.dev task
 * entrypoints, seed scripts — goes through `getTenantContext()` and receives
 * a decrypted, request-scoped TenantContext; nothing downstream ever sees
 * the encrypted envelope or handles the encryption key itself.
 */
export class TenantRepository {
  constructor(private readonly encryptionKeyHex: string) {}

  async create(input: CreateTenantInput): Promise<string> {
    const attrs: AnyKeys<TenantAttrs> = {
      businessName: input.businessName,
      verticalType: input.verticalType,
      timezone: input.timezone,
      currency: input.currency,
      isActive: true,
      serviceArea: input.serviceArea,
      workingHours: input.workingHours,
      serviceCatalog: input.serviceCatalog,
      agentPromptOverrides: input.agentPromptOverrides,
      maxProviderDailyCapacity: input.maxProviderDailyCapacity,
      encryptedCredentials: encryptTenantCredentials(input.credentials, this.encryptionKeyHex),
    };
    const doc = await TenantModel.create(attrs);
    return doc._id.toString();
  }

  async updateCredentials(tenantId: string, credentials: TenantIntegrationCredentials): Promise<void> {
    const filter: FilterQuery<TenantAttrs> = { _id: tenantId };
    const update: UpdateQuery<TenantAttrs> = {
      encryptedCredentials: encryptTenantCredentials(credentials, this.encryptionKeyHex),
    };
    const result = await TenantModel.updateOne(filter, update).exec();
    if (result.matchedCount === 0) throw new NotFoundError("Tenant", tenantId);
  }

  async getTenantContext(tenantId: string): Promise<TenantContext> {
    const doc = await TenantModel.findById(tenantId).exec();
    if (!doc) throw new NotFoundError("Tenant", tenantId);
    return this.toTenantContext(doc);
  }

  private toTenantContext(doc: TenantDoc): TenantContext {
    return {
      tenantId: doc._id.toString(),
      businessName: doc.businessName,
      verticalType: doc.verticalType,
      timezone: doc.timezone,
      currency: doc.currency,
      isActive: doc.isActive,
      serviceArea: doc.serviceArea,
      workingHours: doc.workingHours,
      serviceCatalog: doc.serviceCatalog,
      agentPromptOverrides: doc.agentPromptOverrides,
      maxProviderDailyCapacity: doc.maxProviderDailyCapacity,
      credentials: decryptTenantCredentials(doc.encryptedCredentials, this.encryptionKeyHex),
    };
  }
}
