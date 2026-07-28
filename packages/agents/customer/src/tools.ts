import { parsePhoneNumberWithError, ParseError } from "libphonenumber-js";
import { z } from "zod";
import { defineTool } from "@petgroom/agent-core";
import { CustomerRepository } from "@petgroom/db";

const customerRepository = new CustomerRepository();

export type NormalizePhoneResult = { valid: true; e164: string } | { valid: false; reason: string };

/**
 * E.164 formatting is a deterministic string transform, not a reasoning
 * task — a dedicated tool avoids relying on the model to get edge cases
 * (extensions, missing country code, vanity formatting) right on its own.
 * Defaults to US when the number has no explicit country code; every
 * tenant this platform serves today is US-based. Revisit when a
 * non-US-vertical tenant is onboarded.
 */
export function normalizePhone(phone: string): NormalizePhoneResult {
  try {
    const parsed = parsePhoneNumberWithError(phone, "US");
    if (!parsed.isValid()) {
      return { valid: false, reason: "Number failed validation" };
    }
    return { valid: true, e164: parsed.number };
  } catch (err) {
    const reason = err instanceof ParseError ? err.message : err instanceof Error ? err.message : String(err);
    return { valid: false, reason };
  }
}

export const normalizePhoneTool = defineTool({
  name: "normalizePhone",
  description: "Normalize a phone number to E.164 format (e.g. +15551234567).",
  inputSchema: {
    phone: z.string(),
  },
  handler: async (args) => normalizePhone(args.phone),
});

/**
 * A direct Mongo lookup, not a distinct external integration — kept local to
 * this agent rather than promoted to a packages/tools/* package, since it's
 * a one-line wrap of CustomerRepository used only here. Never touches
 * HubSpot: that's the CRM Agent's job.
 */
export const checkDuplicateCustomerTool = defineTool({
  name: "checkDuplicateCustomer",
  description: "Check whether a customer with this phone or email already exists for this tenant.",
  inputSchema: {
    phone: z.string(),
    email: z.string(),
  },
  handler: async (args, ctx) => {
    const byPhone = await customerRepository.findByPhone(ctx.tenant.tenantId, args.phone);
    if (byPhone) return { isDuplicate: true as const, customerId: byPhone.id };

    const byEmail = await customerRepository.findByEmail(ctx.tenant.tenantId, args.email);
    if (byEmail) return { isDuplicate: true as const, customerId: byEmail.id };

    return { isDuplicate: false as const };
  },
});

export const customerAgentTools = [checkDuplicateCustomerTool, normalizePhoneTool];
