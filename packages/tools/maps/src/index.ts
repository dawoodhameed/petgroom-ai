import { z } from "zod";
import { ExternalServiceError, loadPlatformConfig } from "@petgroom/shared";
import { defineTool, type ToolContext } from "@petgroom/agent-core";

interface DistanceMatrixResponse {
  status: string;
  rows: Array<{
    elements: Array<{
      status: string;
      duration?: { value: number };
      distance?: { value: number };
    }>;
  }>;
}

function apiKeyFor(ctx: ToolContext): string {
  return ctx.tenant.credentials.googleMaps?.apiKey ?? loadPlatformConfig().GOOGLE_MAPS_API_KEY;
}

export const calculateTravelTimeTool = defineTool({
  name: "calculateTravelTime",
  description:
    "Calculate driving travel time and distance between two points via the Google Maps Distance Matrix API.",
  inputSchema: {
    originLat: z.number(),
    originLng: z.number(),
    destinationLat: z.number(),
    destinationLng: z.number(),
  },
  handler: async (args, ctx) => {
    const url = new URL("https://maps.googleapis.com/maps/api/distancematrix/json");
    url.searchParams.set("origins", `${args.originLat},${args.originLng}`);
    url.searchParams.set("destinations", `${args.destinationLat},${args.destinationLng}`);
    url.searchParams.set("mode", "driving");
    url.searchParams.set("key", apiKeyFor(ctx));

    const response = await fetch(url).catch((err) => {
      throw new ExternalServiceError("google-maps", err instanceof Error ? err.message : String(err), {
        cause: err,
      });
    });
    if (!response.ok) {
      throw new ExternalServiceError("google-maps", `HTTP ${response.status}: ${response.statusText}`, {
        retryable: response.status >= 500,
      });
    }

    const data = (await response.json()) as DistanceMatrixResponse;
    if (data.status !== "OK") {
      throw new ExternalServiceError("google-maps", `Distance Matrix API returned status: ${data.status}`);
    }
    const element = data.rows[0]?.elements[0];
    if (!element || element.status !== "OK" || !element.duration || !element.distance) {
      throw new ExternalServiceError(
        "google-maps",
        `No route found between the given points (element status: ${element?.status ?? "missing"})`,
        { retryable: false },
      );
    }

    return {
      durationSeconds: element.duration.value,
      distanceMeters: element.distance.value,
    };
  },
});

interface GeocodeResponse {
  status: string;
  results: Array<{
    formatted_address: string;
    geometry: { location: { lat: number; lng: number } };
    address_components: Array<{ long_name: string; short_name: string; types: string[] }>;
  }>;
}

function componentFor(components: GeocodeResponse["results"][number]["address_components"], type: string): string | undefined {
  return components.find((c) => c.types.includes(type))?.long_name;
}

export const geocodeAddressTool = defineTool({
  name: "geocodeAddress",
  description: "Resolve a free-text address into normalized components and lat/lng via the Google Maps Geocoding API.",
  inputSchema: {
    address: z.string(),
  },
  handler: async (args, ctx) => {
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("address", args.address);
    url.searchParams.set("key", apiKeyFor(ctx));

    const response = await fetch(url).catch((err) => {
      throw new ExternalServiceError("google-maps", err instanceof Error ? err.message : String(err), {
        cause: err,
      });
    });
    if (!response.ok) {
      throw new ExternalServiceError("google-maps", `HTTP ${response.status}: ${response.statusText}`, {
        retryable: response.status >= 500,
      });
    }

    const data = (await response.json()) as GeocodeResponse;
    if (data.status !== "OK") {
      return { found: false as const, status: data.status };
    }
    const result = data.results[0];
    if (!result) return { found: false as const, status: "ZERO_RESULTS" };

    return {
      found: true as const,
      formattedAddress: result.formatted_address,
      lat: result.geometry.location.lat,
      lng: result.geometry.location.lng,
      city: componentFor(result.address_components, "locality"),
      region: componentFor(result.address_components, "administrative_area_level_1"),
      postalCode: componentFor(result.address_components, "postal_code"),
      country: componentFor(result.address_components, "country"),
    };
  },
});

export const mapsTools = [calculateTravelTimeTool, geocodeAddressTool];
