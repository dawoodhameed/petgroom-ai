import { describe, it, expect } from "vitest";
import { findFirstFreeSlot } from "./availability.js";

const BASE = {
  date: "2026-06-15",
  timezone: "America/New_York", // UTC-4 in June (EDT)
  opensAt: "09:00",
  closesAt: "17:00",
};

describe("findFirstFreeSlot", () => {
  it("returns the opening time when there are no busy periods", () => {
    const slot = findFirstFreeSlot({ ...BASE, busyPeriods: [], durationMinutes: 60 });
    expect(slot).not.toBeNull();
    expect(new Date(slot!.start).toISOString()).toBe("2026-06-15T13:00:00.000Z");
    expect(new Date(slot!.end).getTime() - new Date(slot!.start).getTime()).toBe(60 * 60 * 1000);
  });

  it("skips past a busy period that covers the start of the day", () => {
    const slot = findFirstFreeSlot({
      ...BASE,
      busyPeriods: [{ start: "2026-06-15T13:00:00.000Z", end: "2026-06-15T14:00:00.000Z" }],
      durationMinutes: 60,
    });
    expect(slot).not.toBeNull();
    expect(new Date(slot!.start).toISOString()).toBe("2026-06-15T14:00:00.000Z");
  });

  it("finds a gap between two busy periods", () => {
    const slot = findFirstFreeSlot({
      ...BASE,
      busyPeriods: [
        { start: "2026-06-15T13:00:00.000Z", end: "2026-06-15T14:00:00.000Z" },
        { start: "2026-06-15T14:30:00.000Z", end: "2026-06-15T20:00:00.000Z" },
      ],
      durationMinutes: 30,
    });
    expect(slot).not.toBeNull();
    expect(new Date(slot!.start).toISOString()).toBe("2026-06-15T14:00:00.000Z");
  });

  it("returns null when busy periods fill the entire working window", () => {
    const slot = findFirstFreeSlot({
      ...BASE,
      busyPeriods: [{ start: "2026-06-15T13:00:00.000Z", end: "2026-06-15T21:00:00.000Z" }],
      durationMinutes: 30,
    });
    expect(slot).toBeNull();
  });

  it("returns null when the requested duration exceeds the whole working window", () => {
    const slot = findFirstFreeSlot({ ...BASE, busyPeriods: [], durationMinutes: 600 });
    expect(slot).toBeNull();
  });
});
