import { DateTime } from "luxon";
import { z } from "zod";
import { defineTool, type ToolContext } from "@petgroom/agent-core";
import { GroomerRepository, BookingRepository } from "@petgroom/db";
// Google Maps travel-time scoring is disabled — assignment is availability-only for now.
// import { calculateTravelTimeTool } from "@petgroom/tool-maps";
import { findGoogleCalendarAvailabilityTool } from "@petgroom/tool-calendar";
// Distance-based filtering is disabled below (geocoding is off for now) — see findAvailableGroomersTool.
// import { haversineDistanceKm } from "./geo.js";
import { findFirstFreeSlot } from "./availability.js";

const groomerRepository = new GroomerRepository();
const bookingRepository = new BookingRepository();

/** Each existing booking that day costs a provider this many "minutes" of ranking score — tunable. */
// const WORKLOAD_PENALTY_MINUTES_PER_BOOKING = 15;
/** Combined (travel + workload) score at/above which confidence bottoms out at 0. */
// const MAX_REASONABLE_SCORE_MINUTES = 180;

export const findAvailableGroomersTool = defineTool({
  name: "findAvailableGroomers",
  description:
    "Find active providers who have all the required skill tags. " +
    "Pure filtering — does not rank or check time availability; feed the result into rankGroomers.",
  inputSchema: {
    // Geocoding is disabled for now (see packages/agents/customer), so serviceLat/serviceLng are
    // never reliable — distance-based filtering is disabled below rather than silently filtering
    // every candidate out against (0, 0). Kept in the input schema so callers don't need to change.
    serviceLat: z.number(),
    serviceLng: z.number(),
    requiredSkillTags: z.array(z.string()).default([]),
  },
  handler: async (args, ctx) => {
    const all = await groomerRepository.findActiveByTenant(ctx.tenant.tenantId);
    const candidates = all.filter((provider) => {
      // const distanceKm = haversineDistanceKm(provider.homeBaseLat, provider.homeBaseLng, args.serviceLat, args.serviceLng);
      // if (distanceKm > provider.serviceAreaRadiusKm) return false;
      return args.requiredSkillTags.every((tag) => provider.skillTags.includes(tag));
    });

    return {
      candidates: candidates.map((c) => ({ providerId: c.id, name: c.name })),
    };
  },
});

interface RankedCandidate {
  providerId: string;
  name: string;
  // travelTimeMinutes: number; // Google Maps scoring disabled — availability-only assignment for now.
  workloadCount: number;
  recommendedSlot: { start: string; end: string };
  confidenceScore: number;
}

async function rankOneCandidate(
  providerId: string,
  args: { serviceLat: number; serviceLng: number; requestedDate: string; serviceDurationMinutes: number },
  ctx: ToolContext,
): Promise<RankedCandidate | null> {
  const provider = await groomerRepository.findById(ctx.tenant.tenantId, providerId);
  if (!provider) return null;

  const zone = ctx.tenant.timezone;
  const dayStart = DateTime.fromISO(args.requestedDate, { zone }).startOf("day");
  if (!dayStart.isValid) return null;
  const weekday = dayStart.toFormat("cccc").toLowerCase();

  const hours = provider.workingHours.find((h) => h.day === weekday);
  if (!hours || !hours.isOpen || !hours.opensAt || !hours.closesAt) return null;

  const existingBookings = await bookingRepository.findByProviderAndDateRange(
    ctx.tenant.tenantId,
    providerId,
    dayStart.toJSDate(),
    dayStart.endOf("day").toJSDate(),
  );
  if (existingBookings.length >= provider.maxDailyCapacity) return null;

  // Google Maps travel-time lookup — disabled, assignment is availability-only for now.
  // const travel = await calculateTravelTimeTool.handler(
  //   {
  //     originLat: provider.homeBaseLat,
  //     originLng: provider.homeBaseLng,
  //     destinationLat: args.serviceLat,
  //     destinationLng: args.serviceLng,
  //   },
  //   ctx,
  // );
  // const travelTimeMinutes = travel.durationSeconds / 60;

  const calendarId = provider.googleCalendarId ?? ctx.tenant.credentials.googleCalendar.calendarId;
  const availability = await findGoogleCalendarAvailabilityTool.handler(
    {
      calendarId,
      timeMinIso: dayStart.toUTC().toISO()!,
      timeMaxIso: dayStart.endOf("day").toUTC().toISO()!,
    },
    ctx,
  );

  const recommendedSlot = findFirstFreeSlot({
    date: args.requestedDate,
    timezone: zone,
    opensAt: hours.opensAt,
    closesAt: hours.closesAt,
    busyPeriods: availability.busy,
    durationMinutes: args.serviceDurationMinutes,
  });
  if (!recommendedSlot) return null;

  // Travel + workload scoring — disabled. A candidate that survives working-hours, daily-capacity,
  // and calendar-availability checks above is simply considered available.
  // const score = travelTimeMinutes + existingBookings.length * WORKLOAD_PENALTY_MINUTES_PER_BOOKING;
  // const confidenceScore = Math.max(0, Math.min(1, 1 - score / MAX_REASONABLE_SCORE_MINUTES));
  const confidenceScore = 1;

  return {
    providerId,
    name: provider.name,
    workloadCount: existingBookings.length,
    recommendedSlot,
    confidenceScore,
  };
}

export const rankGroomersTool = defineTool({
  name: "rankGroomers",
  description:
    "Deterministically select a candidate provider for a service request by availability alone — working " +
    "hours, daily capacity, and real Google Calendar free/busy. Travel-time and workload-based ranking are " +
    "disabled for now, so the first available candidate is returned. This IS the scheduling decision — " +
    "report its top result as your answer rather than choosing a different provider yourself.",
  inputSchema: {
    candidateProviderIds: z.array(z.string()).min(1),
    serviceLat: z.number(),
    serviceLng: z.number(),
    requestedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    serviceDurationMinutes: z.number().int().positive(),
  },
  handler: async (args, ctx) => {
    const results = await Promise.all(
      args.candidateProviderIds.map((id) => rankOneCandidate(id, args, ctx)),
    );
    const ranked = results.filter((r): r is RankedCandidate => r !== null);
    // Travel + workload sort — disabled. Remaining candidates are availability-equivalent, so the
    // first one found is picked; re-enable this sort if travel-time ranking comes back.
    // ranked.sort((a, b) => a.travelTimeMinutes + a.workloadCount * WORKLOAD_PENALTY_MINUTES_PER_BOOKING
    //   - (b.travelTimeMinutes + b.workloadCount * WORKLOAD_PENALTY_MINUTES_PER_BOOKING));

    const best = ranked[0];
    return {
      ranked,
      bestProviderId: best?.providerId,
      recommendedSlot: best?.recommendedSlot,
      confidenceScore: best?.confidenceScore ?? 0,
    };
  },
});

export const groomersTools = [findAvailableGroomersTool, rankGroomersTool];
