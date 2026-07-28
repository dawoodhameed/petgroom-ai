import { DateTime, Interval } from "luxon";

export interface BusyPeriod {
  start: string;
  end: string;
}

export interface FindFirstFreeSlotInput {
  /** YYYY-MM-DD, interpreted in `timezone` */
  date: string;
  timezone: string;
  /** "HH:mm", tenant/provider-local */
  opensAt: string;
  closesAt: string;
  busyPeriods: BusyPeriod[];
  durationMinutes: number;
}

/**
 * Deterministic first-fit slot finder: walks the provider's working window for
 * the day in chronological order and returns the first gap between busy
 * periods (from Google Calendar freebusy) at least `durationMinutes` long.
 * Returns null if no such gap exists — the ranking engine treats that
 * provider as unavailable that day, it is never left to model judgment.
 */
export function findFirstFreeSlot(input: FindFirstFreeSlotInput): { start: string; end: string } | null {
  const dayStart = DateTime.fromISO(`${input.date}T${input.opensAt}`, { zone: input.timezone });
  const dayEnd = DateTime.fromISO(`${input.date}T${input.closesAt}`, { zone: input.timezone });
  if (!dayStart.isValid || !dayEnd.isValid || dayEnd <= dayStart) return null;

  const busy = input.busyPeriods
    .map((b) => Interval.fromDateTimes(DateTime.fromISO(b.start), DateTime.fromISO(b.end)))
    .filter((i): i is Interval<true> => i.isValid)
    .map((i) => i.intersection(Interval.fromDateTimes(dayStart, dayEnd)))
    .filter((i): i is Interval<true> => i !== null && i.isValid)
    .sort((a, b) => a.start!.toMillis() - b.start!.toMillis());

  let cursor = dayStart;
  for (const period of busy) {
    if (period.start! > cursor && period.start!.diff(cursor, "minutes").minutes >= input.durationMinutes) {
      return { start: cursor.toUTC().toISO()!, end: cursor.plus({ minutes: input.durationMinutes }).toUTC().toISO()! };
    }
    if (period.end! > cursor) cursor = period.end!;
  }

  if (dayEnd.diff(cursor, "minutes").minutes >= input.durationMinutes) {
    return { start: cursor.toUTC().toISO()!, end: cursor.plus({ minutes: input.durationMinutes }).toUTC().toISO()! };
  }
  return null;
}
