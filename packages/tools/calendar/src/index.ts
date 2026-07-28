import { auth, calendar as calendarApi, type calendar_v3 } from "@googleapis/calendar";
import { z } from "zod";
import { ExternalServiceError } from "@petgroom/shared";
import { defineTool, type ToolContext } from "@petgroom/agent-core";

/**
 * Builds the OAuth2 client via `@googleapis/calendar`'s own re-exported `auth.OAuth2`
 * (not a separately installed `google-auth-library`) — the two are structurally
 * incompatible if their versions ever drift, since TS treats OAuth2Client's private
 * fields nominally per-package-instance.
 */
function clientFor(ctx: ToolContext): calendar_v3.Calendar {
  const creds = ctx.tenant.credentials.googleCalendar;
  const oauth2Client = new auth.OAuth2({ clientId: creds.clientId, clientSecret: creds.clientSecret });
  oauth2Client.setCredentials({ refresh_token: creds.refreshToken });
  return calendarApi({ version: "v3", auth: oauth2Client });
}

async function callCalendar<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw new ExternalServiceError("google-calendar", err instanceof Error ? err.message : String(err), {
      cause: err,
    });
  }
}

export const findGoogleCalendarAvailabilityTool = defineTool({
  name: "findGoogleCalendarAvailability",
  description: "Return busy time ranges for a calendar between timeMin and timeMax (RFC3339 timestamps).",
  inputSchema: {
    calendarId: z.string(),
    timeMinIso: z.string(),
    timeMaxIso: z.string(),
  },
  handler: async (args, ctx) => {
    const client = clientFor(ctx);
    const res = await callCalendar(() =>
      client.freebusy.query({
        requestBody: {
          timeMin: args.timeMinIso,
          timeMax: args.timeMaxIso,
          items: [{ id: args.calendarId }],
        },
      }),
    );
    const busy = res.data.calendars?.[args.calendarId]?.busy ?? [];
    return {
      busy: busy.map((period) => ({ start: period.start ?? "", end: period.end ?? "" })),
    };
  },
});

export const createCalendarEventTool = defineTool({
  name: "createCalendarEvent",
  description: "Create an event on a Google Calendar.",
  inputSchema: {
    calendarId: z.string(),
    summary: z.string(),
    description: z.string().optional(),
    startIso: z.string(),
    endIso: z.string(),
    timeZone: z.string(),
    attendeeEmails: z.array(z.string().email()).optional(),
  },
  handler: async (args, ctx) => {
    const client = clientFor(ctx);
    const created = await callCalendar(() =>
      client.events.insert({
        calendarId: args.calendarId,
        requestBody: {
          summary: args.summary,
          description: args.description,
          start: { dateTime: args.startIso, timeZone: args.timeZone },
          end: { dateTime: args.endIso, timeZone: args.timeZone },
          attendees: args.attendeeEmails?.map((email) => ({ email })),
        },
      }),
    );
    if (!created.data.id) {
      throw new ExternalServiceError("google-calendar", "Event created but no id was returned");
    }
    return { eventId: created.data.id };
  },
});

export const updateCalendarEventTool = defineTool({
  name: "updateCalendarEvent",
  description: "Update an existing Google Calendar event's time and/or details.",
  inputSchema: {
    calendarId: z.string(),
    eventId: z.string(),
    summary: z.string().optional(),
    description: z.string().optional(),
    startIso: z.string().optional(),
    endIso: z.string().optional(),
    timeZone: z.string().optional(),
  },
  handler: async (args, ctx) => {
    const client = clientFor(ctx);
    await callCalendar(() =>
      client.events.patch({
        calendarId: args.calendarId,
        eventId: args.eventId,
        requestBody: {
          summary: args.summary,
          description: args.description,
          start: args.startIso ? { dateTime: args.startIso, timeZone: args.timeZone } : undefined,
          end: args.endIso ? { dateTime: args.endIso, timeZone: args.timeZone } : undefined,
        },
      }),
    );
    return { eventId: args.eventId, updated: true as const };
  },
});

export const cancelCalendarEventTool = defineTool({
  name: "cancelCalendarEvent",
  description: "Delete/cancel a Google Calendar event.",
  inputSchema: {
    calendarId: z.string(),
    eventId: z.string(),
  },
  handler: async (args, ctx) => {
    const client = clientFor(ctx);
    await callCalendar(() => client.events.delete({ calendarId: args.calendarId, eventId: args.eventId }));
    return { eventId: args.eventId, cancelled: true as const };
  },
});

export const calendarTools = [
  findGoogleCalendarAvailabilityTool,
  createCalendarEventTool,
  updateCalendarEventTool,
  cancelCalendarEventTool,
];
