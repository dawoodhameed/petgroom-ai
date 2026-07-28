import { Client } from "@hubspot/api-client";
import { FilterOperatorEnum } from "@hubspot/api-client/lib/codegen/crm/contacts/index.js";
import { z } from "zod";
import { ExternalServiceError } from "@petgroom/shared";
import { defineTool, type ToolContext } from "@petgroom/agent-core";

function clientFor(ctx: ToolContext): Client {
  return new Client({ accessToken: ctx.tenant.credentials.hubspot.accessToken });
}

async function callHubSpot<T>(provider: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw new ExternalServiceError(provider, err instanceof Error ? err.message : String(err), { cause: err });
  }
}

export const searchHubSpotContactTool = defineTool({
  name: "searchHubSpotContact",
  description: "Search HubSpot for a contact by phone and/or email. Returns the first match, if any.",
  inputSchema: {
    phone: z.string().optional(),
    email: z.string().optional(),
  },
  handler: async (args, ctx) => {
    if (!args.phone && !args.email) {
      throw new Error("searchHubSpotContact requires at least one of phone or email");
    }
    const client = clientFor(ctx);

    // filterGroups are OR'd together; filters within one group are AND'd — so phone/email
    // go in separate groups to match on either, not both.
    const filterGroups = [
      ...(args.phone
        ? [{ filters: [{ propertyName: "phone", operator: FilterOperatorEnum.Eq, value: args.phone }] }]
        : []),
      ...(args.email
        ? [{ filters: [{ propertyName: "email", operator: FilterOperatorEnum.Eq, value: args.email }] }]
        : []),
    ];

    const result = await callHubSpot("hubspot", () =>
      client.crm.contacts.searchApi.doSearch({
        filterGroups,
        properties: ["email", "phone", "firstname", "lastname", "address"],
        limit: 1,
      }),
    );

    const match = result.results[0];
    if (!match) {
      return { found: false as const };
    }
    return {
      found: true as const,
      contactId: match.id,
      properties: match.properties as Record<string, string>,
    };
  },
});

export const createHubSpotContactTool = defineTool({
  name: "createHubSpotContact",
  description: "Create a new HubSpot contact.",
  inputSchema: {
    email: z.string().email(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    phone: z.string().optional(),
    address: z.string().optional(),
  },
  handler: async (args, ctx) => {
    const client = clientFor(ctx);
    const properties: Record<string, string> = { email: args.email };
    if (args.firstName) properties.firstname = args.firstName;
    if (args.lastName) properties.lastname = args.lastName;
    if (args.phone) properties.phone = args.phone;
    if (args.address) properties.address = args.address;

    const created = await callHubSpot("hubspot", () =>
      client.crm.contacts.basicApi.create({ properties, associations: [] }),
    );

    return { contactId: created.id };
  },
});

export const updateHubSpotContactTool = defineTool({
  name: "updateHubSpotContact",
  description: "Update properties on an existing HubSpot contact.",
  inputSchema: {
    contactId: z.string(),
    properties: z.record(z.string(), z.string()),
  },
  handler: async (args, ctx) => {
    const client = clientFor(ctx);
    await callHubSpot("hubspot", () =>
      client.crm.contacts.basicApi.update(args.contactId, { properties: args.properties }),
    );
    return { contactId: args.contactId, updated: true as const };
  },
});

export const hubspotTools = [searchHubSpotContactTool, createHubSpotContactTool, updateHubSpotContactTool];
