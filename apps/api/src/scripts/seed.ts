import { connectToDatabase, disconnectFromDatabase } from "@petgroom/db";
import { rootLogger, type TenantIntegrationCredentials, type WorkingHours, type Weekday } from "@petgroom/shared";
import { config } from "../config/index.js";
import { tenantRepository, groomerRepository } from "../container.js";

const log = rootLogger.child({ script: "seed" });

/** All integrations are optional for local/demo seeding — placeholders are fine until a real credential is set. */
function optionalEnv(name: string, placeholder: string): string {
  return process.env[name] ?? placeholder;
}

const WEEKDAY_HOURS = (days: Weekday[], opensAt: string, closesAt: string): WorkingHours[] =>
  (["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as Weekday[]).map((day) => ({
    day,
    isOpen: days.includes(day),
    opensAt: days.includes(day) ? opensAt : undefined,
    closesAt: days.includes(day) ? closesAt : undefined,
  }));

const BUSINESS_DAYS: Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday"];

async function main(): Promise<void> {
  await connectToDatabase(config.MONGODB_URI);

  const credentials: TenantIntegrationCredentials = {
    hubspot: { accessToken: optionalEnv("SEED_TENANT_HUBSPOT_ACCESS_TOKEN", "unset") },
    googleCalendar: {
      clientId: optionalEnv("SEED_TENANT_GOOGLE_CALENDAR_CLIENT_ID", "unset"),
      clientSecret: optionalEnv("SEED_TENANT_GOOGLE_CALENDAR_CLIENT_SECRET", "unset"),
      refreshToken: optionalEnv("SEED_TENANT_GOOGLE_CALENDAR_REFRESH_TOKEN", "unset"),
      calendarId: optionalEnv("SEED_TENANT_GOOGLE_CALENDAR_ID", "unset"),
    },
    vapi: {
      apiKey: optionalEnv("SEED_TENANT_VAPI_API_KEY", "unset"),
      phoneNumberId: optionalEnv("SEED_TENANT_VAPI_PHONE_NUMBER_ID", "unset"),
      assistantId: optionalEnv("SEED_TENANT_VAPI_ASSISTANT_ID", "unset"),
    },
    twilio: {
      accountSid: optionalEnv("SEED_TENANT_TWILIO_ACCOUNT_SID", "unset"),
      authToken: optionalEnv("SEED_TENANT_TWILIO_AUTH_TOKEN", "unset"),
      fromNumber: optionalEnv("SEED_TENANT_TWILIO_FROM_NUMBER", "+10000000000"),
    },
    resend: {
      apiKey: optionalEnv("SEED_TENANT_RESEND_API_KEY", "unset"),
      fromEmail: optionalEnv("SEED_TENANT_RESEND_FROM_EMAIL", "seed@pawsomegrooming.example"),
    },
  };

  const tenantId = await tenantRepository.create({
    businessName: "Pawsome Mobile Grooming",
    verticalType: "mobile-dog-grooming",
    timezone: "America/New_York",
    currency: "USD",
    serviceArea: {
      baseAddress: "30 Rockefeller Plaza, New York, NY",
      baseLat: 40.7587,
      baseLng: -73.9787,
      radiusKm: 25,
    },
    workingHours: WEEKDAY_HOURS(BUSINESS_DAYS, "09:00", "17:00"),
    serviceCatalog: [
      {
        id: "basic-bath-brush",
        name: "Basic Bath & Brush",
        description: "Bath, brush-out, nail trim — for small/medium dogs",
        durationMinutes: 60,
        basePriceCents: 6500,
        requiredSkillTags: ["dog", "bath", "brush"],
      },
      {
        id: "full-groom",
        name: "Full Groom",
        description: "Bath, haircut, nail trim, ear cleaning — all sizes",
        durationMinutes: 90,
        basePriceCents: 9500,
        requiredSkillTags: ["dog", "full-groom", "haircut"],
      },
    ],
    agentPromptOverrides: {},
    maxProviderDailyCapacity: 8,
    credentials,
  });
  log.info({ tenantId }, "Created demo tenant");

  const groomer = await groomerRepository.create({
    tenantId,
    name: "Jamie Rivera",
    email: "jamie@pawsomegrooming.example",
    phone: "+12025550100",
    skillTags: ["dog", "bath", "brush", "full-groom", "haircut"],
    homeBaseLat: 40.7587,
    homeBaseLng: -73.9787,
    serviceAreaRadiusKm: 25,
    workingHours: WEEKDAY_HOURS(BUSINESS_DAYS, "08:00", "18:00"),
    maxDailyCapacity: 6,
    googleCalendarId: credentials.googleCalendar.calendarId,
  });
  log.info({ groomerId: groomer.id }, "Created demo groomer");

  const groomer2 = await groomerRepository.create({
    tenantId,
    name: "Riley Chen",
    email: "riley@pawsomegrooming.example",
    phone: "+12025550101",
    skillTags: ["dog", "bath", "brush", "full-groom", "haircut"],
    homeBaseLat: 40.7587,
    homeBaseLng: -73.9787,
    serviceAreaRadiusKm: 25,
    workingHours: WEEKDAY_HOURS(BUSINESS_DAYS, "08:00", "18:00"),
    maxDailyCapacity: 6,
    googleCalendarId: credentials.googleCalendar.calendarId,
  });
  log.info({ groomerId: groomer2.id }, "Created demo groomer");

  log.info(
    { tenantId, header: `x-tenant-id: ${tenantId}` },
    "Seed complete — use this tenantId as the x-tenant-id header when calling the API",
  );

  await disconnectFromDatabase();
}

main().catch((err) => {
  log.error({ err }, "Seed script failed");
  process.exitCode = 1;
});
