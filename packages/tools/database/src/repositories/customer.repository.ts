import type { AnyKeys, FilterQuery, UpdateQuery } from "mongoose";
import type { Address, CustomerDTO } from "@petgroom/shared";
import { NotFoundError } from "@petgroom/shared";
import { CustomerModel, type CustomerAttrs } from "../models/Customer.js";

export interface UpsertCustomerInput {
  tenantId: string;
  name: string;
  phone: string;
  email: string;
  address: Address;
  notes?: string;
}

export class CustomerRepository {
  async findByPhone(tenantId: string, phone: string): Promise<CustomerDTO | null> {
    const filter: FilterQuery<CustomerAttrs> = { tenantId, phone };
    const doc = await CustomerModel.findOne(filter).exec();
    return doc ? (doc.toJSON() as unknown as CustomerDTO) : null;
  }

  async findByEmail(tenantId: string, email: string): Promise<CustomerDTO | null> {
    const filter: FilterQuery<CustomerAttrs> = { tenantId, email };
    const doc = await CustomerModel.findOne(filter).exec();
    return doc ? (doc.toJSON() as unknown as CustomerDTO) : null;
  }

  async findById(tenantId: string, id: string): Promise<CustomerDTO | null> {
    const filter: FilterQuery<CustomerAttrs> = { _id: id, tenantId };
    const doc = await CustomerModel.findOne(filter).exec();
    return doc ? (doc.toJSON() as unknown as CustomerDTO) : null;
  }

  async create(input: UpsertCustomerInput): Promise<CustomerDTO> {
    const attrs: AnyKeys<CustomerAttrs> = input;
    const doc = await CustomerModel.create(attrs);
    return doc.toJSON() as unknown as CustomerDTO;
  }

  async update(tenantId: string, id: string, patch: Partial<UpsertCustomerInput>): Promise<CustomerDTO> {
    const filter: FilterQuery<CustomerAttrs> = { _id: id, tenantId };
    const update: UpdateQuery<CustomerAttrs> = patch;
    const doc = await CustomerModel.findOneAndUpdate(filter, update, { new: true }).exec();
    if (!doc) throw new NotFoundError("Customer", id);
    return doc.toJSON() as unknown as CustomerDTO;
  }

  async setHubspotContactId(tenantId: string, id: string, hubspotContactId: string): Promise<void> {
    const filter: FilterQuery<CustomerAttrs> = { _id: id, tenantId };
    const update: UpdateQuery<CustomerAttrs> = { hubspotContactId };
    const result = await CustomerModel.updateOne(filter, update).exec();
    if (result.matchedCount === 0) throw new NotFoundError("Customer", id);
  }
}
