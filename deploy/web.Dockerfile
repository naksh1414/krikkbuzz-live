# syntax=docker/dockerfile:1
# Build one zone: --build-arg APP=shell|match|play. Needs `output: 'standalone'` in the zone's next.config.
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

FROM base AS build
ARG APP
# rewrites are baked in at build time, so point them at the compose service names
ARG API_URL=http://api:4000
ARG MATCH_URL=http://match:3001
ARG PLAY_URL=http://play:3002
ENV API_URL=$API_URL MATCH_URL=$MATCH_URL PLAY_URL=$PLAY_URL
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "${APP}..."
RUN pnpm --filter "${APP}" build && mkdir -p apps/${APP}/public

FROM node:22-alpine AS run
ARG APP
ARG PORT=3000
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=${PORT} APP=${APP}
WORKDIR /srv
COPY --from=build --chown=node:node /repo/apps/${APP}/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/${APP}/.next/static ./apps/${APP}/.next/static
COPY --from=build --chown=node:node /repo/apps/${APP}/public ./apps/${APP}/public
USER node
EXPOSE ${PORT}
# any HTTP answer below 500 counts as alive (zones serve under a basePath)
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/').then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))"
CMD ["sh", "-c", "exec node apps/$APP/server.js"]
