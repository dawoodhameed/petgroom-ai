# petgroom-ai

A multi-tenant, agentic AI booking platform for service businesses, built on the Claude Agent SDK and Trigger.dev. The first tenant vertical is mobile dog grooming; the platform is designed so a dental clinic, salon, HVAC company, or any other appointment-based business can be onboarded by swapping tenant config, prompts, and tools — never by branching the agent code.

## Architecture

- **Trigger.dev** is the orchestration engine — every business workflow (booking, confirmation, reminders, follow-ups) is a Trigger.dev task with real retries, idempotency, and waitpoint-based pause/resume.
- **Claude Agent SDK** is the reasoning engine — each agent is a narrow, single-responsibility wrapper around `query()` with a locked-down in-process MCP tool server and the SDK's native `outputFormat: json_schema`, so agents exchange typed structured JSON, never free text.
- **MongoDB / Mongoose** is the data store — 11 spec'd collections plus a `Tenant` collection carrying per-tenant config and encrypted integration credentials.
- **HubSpot, Google Calendar, Google Maps, Resend** are reached only through `packages/tools/*` — never directly from an agent's prompt.
- **OpenTelemetry** — every agent invocation and every tool call is wrapped in a span (`packages/shared/src/telemetry`); set `OTEL_EXPORTER_OTLP_ENDPOINT` to export them, otherwise they're safely no-op'd.

See `packages/agents/core` for the agent framework and `packages/tools/database` for the tenant/data model — those two packages are the foundation everything else builds on.

### Multi-tenancy

Every tenant-owned Mongo document carries a `tenantId`. A `TenantContext` (decrypted config + credentials) is resolved once per request/workflow run and threaded explicitly through every agent/tool call, with a secondary `AsyncLocalStorage`-backed channel (`packages/shared/src/tenant/context.ts`) for logging/tracing auto-enrichment. Per-tenant third-party credentials are stored AES-256-GCM-encrypted on the `Tenant` document (`packages/tools/database/src/crypto/tenantSecrets.ts`) — the platform-level `ANTHROPIC_API_KEY`/`MONGODB_URI`/`TRIGGER_SECRET_KEY` are the only secrets that live in `.env`.

### The booking flow

This flow is deliberately simplified from the original spec by product decision: no Vapi voice call, no payment step (see "Scope decisions" below).

```
POST /api/v1/bookings → booking.workflow.ts
  → Customer Agent (validate/normalize, geocode, duplicate check)
  → CRM Agent (HubSpot search/create/update + Mongo Customer upsert)
  → Booking Agent, action "create" (pending_confirmation Booking record)
  → outbound-call.workflow.ts: run PAUSES on a Trigger.dev waitpoint token
  → POST /api/v1/bookings/:bookingId/confirm completes the token → run resumes
  → Scheduling Agent (deterministic ranking engine in packages/tools/groomers —
    travel time, workload, working hours, real Google Calendar availability;
    never an LLM free-choice)
  → Booking Agent, action "schedule" (Google Calendar event + Booking record update)
  → Notification Agent (confirmation email via Resend)
  → reminder.workflow.ts / followup.workflow.ts scheduled with a `delay`
```

There is no separate "Parent Agent" LLM call in the runtime path — `booking.workflow.ts`
itself plays that role. It sequences the other agents and never contains business logic
(no pricing, no ranking, no reasoning — those live in the agents/tools it calls), which is
exactly the constraint the spec places on the Parent Agent; Trigger.dev is the orchestration
engine, so the orchestration is naturally expressed as workflow code rather than a second
LLM hop that would just be routing tool calls. `packages/agents/parent` remains a stub for
this reason, not an oversight.

### Scope decisions (product-directed simplifications)

Three deliberate simplifications versus the original spec, made to keep the first working
version simple rather than build every integration up front:

1. **Confirmation is a plain REST callback, not a Vapi voice call.** The Trigger.dev
   waitpoint pause/resume mechanism the spec's voice step needs is still real and fully
   wired (`outbound-call.workflow.ts`, `wait.createToken`/`wait.forToken`/`wait.completeToken`)
   — only the "how does it get confirmed" step changed. Swapping in a real Vapi call later
   means implementing `packages/agents/voice` + `packages/tools/vapi` and having
   `outbound-call.workflow.ts` start the call before it waits; the pause/resume plumbing
   doesn't change.
2. **No payment step.** `packages/agents/payment` and `packages/tools/payment` (Stripe)
   are unbuilt stubs. The flow goes straight from calendar booking to the confirmation
   email.
3. **Notification is email-only.** `packages/tools/twilio` (SMS) is an unbuilt stub;
   `packages/agents/notification` only sends via Resend.

None of this is a gap discovered late — it's what was asked for. See
`trigger/src/agentSteps.ts` for the one-paragraph explanation kept next to the code.

## Repo layout

```
apps/api/                  Express app: tenant-context middleware, health checks,
                            booking form + confirmation endpoints, seed script
packages/shared/           Tenant/domain/agent types, config loader, logger,
                            OTel init + span helpers, error hierarchy
packages/tools/database/   Mongoose models (11 collections + Tenant), repositories,
                            tenant-secret encryption, DB connection
packages/agents/core/      The agent framework itself (Claude Agent SDK wrapper)
packages/agents/*          One package per agent (parent/customer/crm/voice/
                            scheduling/booking/payment/notification)
packages/tools/*           One package per external integration (hubspot/calendar/
                            maps/groomers/booking/payment/resend/twilio/vapi)
trigger/                   Trigger.dev tasks: booking/outbound-call/reminder/followup
                            workflows, trigger.config.ts
```

`packages/agents/core` is one addition beyond the spec's literal folder list: every concrete agent needs the same SDK-wrapping, structured-output-enforcement, and OTel/logging plumbing, so it lives once here instead of copy-pasted into all eight agent packages.

## Status

**Done** — every package builds, typechecks, and (where there's deterministic logic worth
covering) has passing unit tests:

- **Foundation**: monorepo skeleton, all 11 Mongoose collections + `Tenant` (AES-256-GCM
  encrypted credentials), the agent framework core on the real Claude Agent SDK (verified
  against the installed SDK's type definitions, not guessed), Express skeleton, OTel
  exporter wiring.
- **Agents, all real, all wired into the workflows**: Customer (validate/normalize/geocode/
  dedupe), CRM (HubSpot ↔ Mongo sync), Scheduling (ranking), Booking (record + Calendar
  lifecycle — create/schedule/cancel actions), Notification (email).
- **Tool integrations, all real**: `@hubspot/api-client`, `@googleapis/calendar` (OAuth2
  refresh-token flow), Google Distance Matrix + Geocoding REST, `resend`, plus the
  deterministic scheduling engine itself (service-area/skill-tag filtering, workload from
  Mongo, real travel time, real Calendar availability, timezone-aware first-fit slot finder).
- **Trigger.dev workflows**: `booking-workflow` (idempotent, full agent chain),
  `outbound-call-workflow` (waitpoint pause/resume), `reminder-workflow` /
  `followup-workflow` (delayed triggers, own idempotency, skip-if-cancelled).
- **REST API**: `POST /api/v1/bookings` (submit), `POST /api/v1/bookings/:bookingId/confirm`
  (resume the paused workflow).
- **Tests**: `vitest` unit tests for the scheduling slot-finder and geo-distance math, the
  tenant-credential encryption round-trip, phone normalization, and idempotency-key hashing
  — the deterministic logic where regressions would be silent and expensive.
- **Seed script**: `pnpm --filter @petgroom/api run seed` creates a demo tenant (with
  HubSpot/Calendar/Resend credentials read from `SEED_TENANT_*` env vars) and one groomer;
  prints the `tenantId` to use as `x-tenant-id`.

**Unbuilt by design** (see "Scope decisions" above): `packages/agents/{voice,payment}`,
`packages/tools/{vapi,payment,twilio}`, and their webhook handlers. Wiring these in later
doesn't require touching the workflow control-flow — it's additive.

## Local setup

```bash
nvm use            # Node 22 (see .nvmrc)
pnpm install
cp .env.example .env   # fill in ANTHROPIC_API_KEY, MONGODB_URI, TRIGGER_*, GOOGLE_MAPS_API_KEY,
                        # TENANT_SECRETS_ENCRYPTION_KEY (openssl rand -hex 32), and the
                        # SEED_TENANT_* vars for HubSpot/Google Calendar/Resend
docker compose up -d mongodb redis
pnpm run build
pnpm run typecheck
pnpm run test
pnpm --filter @petgroom/api run seed   # creates a demo tenant + groomer, prints the tenantId
pnpm --filter @petgroom/api run dev
```

Per-tenant integration credentials (HubSpot, Google Calendar, Resend, and the unused
Vapi/Stripe/Twilio placeholders) are never read from `.env` at runtime by the API or
workflows — they're encrypted onto the `Tenant` document by the seed script. `.env` only
holds platform-level infrastructure secrets.

### Trying it end to end

```bash
# 1. Submit a booking (replace <tenantId> with the seed script's output)
curl -X POST http://localhost:3000/api/v1/bookings \
  -H "Content-Type: application/json" -H "x-tenant-id: <tenantId>" \
  -d '{"name":"Jane Doe","phone":"202-555-0110","email":"jane@example.com",
       "address":"350 5th Ave, New York, NY","preferredDate":"2026-07-01",
       "preferredTime":"morning","petName":"Rex","petType":"dog","packageId":"basic-bath-brush"}'
# → { "runId": "..." }

# 2. Confirm it (the bookingId is visible in the Trigger.dev dashboard/logs for that run)
curl -X POST http://localhost:3000/api/v1/bookings/<bookingId>/confirm \
  -H "Content-Type: application/json" -H "x-tenant-id: <tenantId>" \
  -d '{"confirmed": true}'
# → workflow resumes: Scheduling -> Booking (Calendar) -> confirmation email
```

## Docker

`docker-compose.yml` runs MongoDB + Redis + the API (`apps/api/Dockerfile`, multi-stage pnpm
build). The trigger.dev workflows are deployed separately via `pnpm --filter @petgroom/trigger run deploy`
(Trigger.dev's own hosted/self-hosted worker infrastructure), not this Docker Compose file.
