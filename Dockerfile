# syntax=docker/dockerfile:1
# Multi-stage production Dockerfile for Meridian Stock Analysis (Google Cloud Run)

FROM node:22-bookworm-slim AS builder
WORKDIR /app

# Copy workspace manifests first for layer caching
COPY package.json package-lock.json ./
COPY packages/core/package.json ./packages/core/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN npm ci --workspace=@meridian/core --workspace=@meridian/web --include-workspace-root

# Copy source code and build @meridian/core + @meridian/web
COPY packages/core ./packages/core
COPY apps/web ./apps/web

ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build --workspace=@meridian/core && npm run build --workspace=@meridian/web && mkdir -p /app/apps/web/node_modules

FROM node:22-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=8080

# Copy runtime workspace artifacts & production node_modules (both root and workspace-local)
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/core/package.json ./packages/core/package.json
COPY --from=builder /app/packages/core/dist ./packages/core/dist
COPY --from=builder /app/apps/web/package.json ./apps/web/package.json
COPY --from=builder /app/apps/web/node_modules ./apps/web/node_modules
COPY --from=builder /app/apps/web/next.config.ts ./apps/web/next.config.ts
COPY --from=builder /app/apps/web/public ./apps/web/public
COPY --from=builder /app/apps/web/.next ./apps/web/.next

# Ensure local fallback directory is writable when DATABASE_URL is not attached
RUN mkdir -p /app/data && chmod 777 /app/data

EXPOSE 8080

WORKDIR /app/apps/web
CMD ["sh", "-c", "NEXT_BIN=/app/apps/web/node_modules/.bin/next; [ -x \"$NEXT_BIN\" ] || NEXT_BIN=/app/node_modules/.bin/next; exec \"$NEXT_BIN\" start -H 0.0.0.0 -p ${PORT:-8080}"]
