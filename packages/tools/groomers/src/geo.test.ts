import { describe, it, expect } from "vitest";
import { haversineDistanceKm } from "./geo.js";

describe("haversineDistanceKm", () => {
  it("returns 0 for identical points", () => {
    expect(haversineDistanceKm(40.7128, -74.006, 40.7128, -74.006)).toBeCloseTo(0, 6);
  });

  it("matches the known distance between NYC and Philadelphia (~130km)", () => {
    // NYC: 40.7128, -74.0060 — Philadelphia: 39.9526, -75.1652
    const distance = haversineDistanceKm(40.7128, -74.006, 39.9526, -75.1652);
    expect(distance).toBeGreaterThan(120);
    expect(distance).toBeLessThan(140);
  });

  it("is symmetric", () => {
    const a = haversineDistanceKm(34.05, -118.25, 36.17, -115.14);
    const b = haversineDistanceKm(36.17, -115.14, 34.05, -118.25);
    expect(a).toBeCloseTo(b, 9);
  });
});
