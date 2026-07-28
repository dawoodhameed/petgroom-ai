import type { AnyKeys, FilterQuery } from "mongoose";
import type { ProviderDTO } from "@petgroom/shared";
import { GroomerModel, type GroomerAttrs } from "../models/Groomer.js";

export interface CreateGroomerInput {
  tenantId: string;
  name: string;
  email: string;
  phone: string;
  skillTags: string[];
  homeBaseLat: number;
  homeBaseLng: number;
  serviceAreaRadiusKm: number;
  workingHours: GroomerAttrs["workingHours"];
  maxDailyCapacity: number;
  googleCalendarId?: string;
}

export class GroomerRepository {
  /** Used by the seed script — there is no admin UI for this yet. */
  async create(input: CreateGroomerInput): Promise<ProviderDTO> {
    const attrs: AnyKeys<GroomerAttrs> = { ...input, isActive: true };
    const doc = await GroomerModel.create(attrs);
    return doc.toJSON() as unknown as ProviderDTO;
  }

  /** All active providers for a tenant — the Scheduling Agent's ranking engine filters/ranks from this set. */
  async findActiveByTenant(tenantId: string): Promise<ProviderDTO[]> {
    const filter: FilterQuery<GroomerAttrs> = { tenantId, isActive: true };
    const docs = await GroomerModel.find(filter).exec();
    return docs.map((d) => d.toJSON() as unknown as ProviderDTO);
  }

  async findById(tenantId: string, id: string): Promise<ProviderDTO | null> {
    const filter: FilterQuery<GroomerAttrs> = { _id: id, tenantId };
    const doc = await GroomerModel.findOne(filter).exec();
    return doc ? (doc.toJSON() as unknown as ProviderDTO) : null;
  }
}
