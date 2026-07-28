import { z } from "zod";
import { defineTool } from "@petgroom/agent-core";
import { CustomerRepository, BookingRepository } from "@petgroom/db";

const customerRepository = new CustomerRepository();
const bookingRepository = new BookingRepository();

const addressInputSchema = {
  raw: z.string(),
  line1: z.string().optional(),
  city: z.string().optional(),
  region: z.string().optional(),
  postalCode: z.string().optional(),
  country: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
};

/**
 * The only place a Customer Mongo document is written — the CRM Agent owns
 * "store the HubSpot contact id inside MongoDB" per its spec responsibility,
 * so contact sync and the local record write happen together, atomically
 * from the workflow's point of view (one agent turn, not two agents racing).
 */
export const upsertCustomerRecordTool = defineTool({
  name: "upsertCustomerRecord",
  description: "Create or update this tenant's Customer record in MongoDB, keyed by phone.",
  inputSchema: {
    name: z.string(),
    phone: z.string(),
    email: z.string(),
    address: z.object(addressInputSchema),
    notes: z.string().optional(),
    hubspotContactId: z.string(),
  },
  handler: async (args, ctx) => {
    const existing = await customerRepository.findByPhone(ctx.tenant.tenantId, args.phone);
    if (existing) {
      const updated = await customerRepository.update(ctx.tenant.tenantId, existing.id, {
        name: args.name,
        email: args.email,
        address: args.address,
        notes: args.notes,
      });
      await customerRepository.setHubspotContactId(ctx.tenant.tenantId, existing.id, args.hubspotContactId);
      return { customerId: updated.id, isNew: false as const };
    }

    const created = await customerRepository.create({
      tenantId: ctx.tenant.tenantId,
      name: args.name,
      phone: args.phone,
      email: args.email,
      address: args.address,
      notes: args.notes,
    });
    await customerRepository.setHubspotContactId(ctx.tenant.tenantId, created.id, args.hubspotContactId);
    return { customerId: created.id, isNew: true as const };
  },
});

export const getPreviousBookingsTool = defineTool({
  name: "getPreviousBookings",
  description: "Return this customer's past booking history.",
  inputSchema: {
    customerId: z.string(),
  },
  handler: async (args, ctx) => {
    const bookings = await bookingRepository.findByCustomerId(ctx.tenant.tenantId, args.customerId);
    return {
      bookings: bookings.map((b) => ({
        bookingId: b.id,
        status: b.status,
        requestedDate: b.requestedDate,
        serviceCatalogItemId: b.serviceCatalogItemId,
      })),
    };
  },
});

export const crmAgentLocalTools = [upsertCustomerRecordTool, getPreviousBookingsTool];
