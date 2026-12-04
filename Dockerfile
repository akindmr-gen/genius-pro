# Genius Pro: tek Dockerfile, iki hedef (api, web). İşçi api imajını kullanır.
FROM node:22-alpine AS base
RUN corepack enable && apk add --no-cache openssl
WORKDIR /app

FROM base AS build
ARG API_INTERNAL_URL=http://api:4000
ENV API_INTERNAL_URL=$API_INTERNAL_URL
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @gp/db generate \
 && pnpm --filter @gp/db build \
 && pnpm --filter @gp/api build \
 && pnpm --filter @gp/web build

FROM base AS api
COPY --from=build /app /app
WORKDIR /app/apps/api
EXPOSE 4000
CMD ["node", "dist/main.js"]

FROM base AS web
COPY --from=build /app /app
WORKDIR /app/apps/web
EXPOSE 3000
CMD ["pnpm", "start"]
