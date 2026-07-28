FROM node:22-slim AS base
RUN corepack enable
WORKDIR /app

# pnpm needs every workspace package's package.json to resolve the lockfile,
# even packages apps/api never imports at runtime (agents/tools are only
# used by trigger/, a separate deploy target) — copy just the manifests here
# so this layer only invalidates when a dependency actually changes.
FROM base AS deps
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml* ./
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/tools/database/package.json packages/tools/database/package.json
COPY packages/agents/core/package.json packages/agents/core/package.json
COPY packages/agents/booking/package.json packages/agents/booking/package.json
COPY packages/agents/crm/package.json packages/agents/crm/package.json
COPY packages/agents/customer/package.json packages/agents/customer/package.json
COPY packages/agents/notification/package.json packages/agents/notification/package.json
COPY packages/agents/parent/package.json packages/agents/parent/package.json
COPY packages/agents/payment/package.json packages/agents/payment/package.json
COPY packages/agents/scheduling/package.json packages/agents/scheduling/package.json
COPY packages/agents/voice/package.json packages/agents/voice/package.json
COPY packages/tools/booking/package.json packages/tools/booking/package.json
COPY packages/tools/calendar/package.json packages/tools/calendar/package.json
COPY packages/tools/groomers/package.json packages/tools/groomers/package.json
COPY packages/tools/hubspot/package.json packages/tools/hubspot/package.json
COPY packages/tools/maps/package.json packages/tools/maps/package.json
COPY packages/tools/payment/package.json packages/tools/payment/package.json
COPY packages/tools/resend/package.json packages/tools/resend/package.json
COPY packages/tools/twilio/package.json packages/tools/twilio/package.json
COPY packages/tools/vapi/package.json packages/tools/vapi/package.json
COPY trigger/package.json trigger/package.json
RUN pnpm install --frozen-lockfile

# apps/api's own runtime dependency graph is only @petgroom/shared + @petgroom/db
# (everything else lives behind @trigger.dev/sdk's task-trigger boundary) —
# only those need real source copied in and built.
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/tools/database packages/tools/database
COPY apps/api apps/api
RUN pnpm --filter @petgroom/shared run build \
  && pnpm --filter @petgroom/db run build \
  && pnpm --filter @petgroom/api run build

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/shared ./packages/shared
COPY --from=build /app/packages/tools/database ./packages/tools/database
COPY --from=build /app/apps/api ./apps/api
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["node", "dist/server.js"]
