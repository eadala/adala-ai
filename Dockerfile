# ══════════════════════════════════════════════════════════
#  عدالة AI — Dockerfile للنشر على Hetzner + Coolify
#  Multi-stage: Build → Production
# ══════════════════════════════════════════════════════════

# ── Stage 1: Builder ─────────────────────────────────────
FROM node:22-alpine AS builder

# Install pnpm (pin 9.15.x). Do not float to pnpm 10 via `pnpm@latest` —
# v10 deploy requires inject-workspace-packages or legacy mode.
# Repo .npmrc sets force-legacy-deploy=true so deploy also survives pnpm ≥10.
RUN npm install -g pnpm@9.15.9

WORKDIR /app

# Copy workspace manifests first (for layer caching)
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc tsconfig.base.json ./
# Copy lib packages (shared across workspace)
COPY lib/ ./lib/

# Copy artifacts source
COPY artifacts/api-server/ ./artifacts/api-server/
COPY artifacts/adala/      ./artifacts/adala/

# Install ALL workspace dependencies
RUN pnpm install --no-frozen-lockfile

# Frontend Clerk publishable key is Vite build-time only.
# Without these ARGs, Coolify/build-arg values are ignored and the SPA calls
# publishableKeyFromHost(hostname) which invents clerk.<host> (blank SignIn).
ARG VITE_CLERK_PUBLISHABLE_KEY
ARG VITE_CLERK_PROXY_URL
# Optional: bake explicit sandbox enablement for non-apex hosts.
# staging.adalahai.com is also allowed by hostname policy without this flag.
# Production apex hosts refuse sandbox even if this is set.
ARG VITE_ENABLE_DEV_SANDBOX
ENV VITE_CLERK_PUBLISHABLE_KEY=$VITE_CLERK_PUBLISHABLE_KEY
ENV VITE_CLERK_PROXY_URL=$VITE_CLERK_PROXY_URL
ENV VITE_ENABLE_DEV_SANDBOX=$VITE_ENABLE_DEV_SANDBOX
RUN test -n "$VITE_CLERK_PUBLISHABLE_KEY" \
  || (echo "ERROR: VITE_CLERK_PUBLISHABLE_KEY build-arg is required (pk_test_ for staging)" >&2; exit 1)

# Build frontend (Vite → static HTML/JS/CSS)
RUN pnpm --filter @workspace/adala build

# Build backend (esbuild → single bundled dist/index.mjs)
RUN pnpm --filter @workspace/api-server build

# Flat production node_modules for runtime externals (@aws-sdk/* in build.mjs).
# Relies on .npmrc force-legacy-deploy=true (pnpm 9 + pnpm 10 compatible).
RUN pnpm --filter @workspace/api-server deploy --prod /app/api-runtime \
    && test -d /app/api-runtime/node_modules/@aws-sdk/client-s3 \
    && cp -a /app/artifacts/api-server/dist/. /app/api-runtime/dist/


# ── Stage 2: Production ──────────────────────────────────
FROM node:22-alpine AS production

# Security: run as non-root
RUN addgroup -g 1001 -S adala && adduser -u 1001 -S adala -G adala

WORKDIR /app

# Copy built backend + production runtime deps (@aws-sdk/* are esbuild externals)
COPY --from=builder --chown=adala:adala /app/api-runtime/dist/ ./dist/
COPY --from=builder --chown=adala:adala /app/api-runtime/node_modules/ ./node_modules/

# Copy built frontend static files (vite → dist4/public, build script → dist-stable)
COPY --from=builder --chown=adala:adala /app/artifacts/adala/dist-stable/ ./public/


USER adala

# Tell the Express server to serve ./public in production
ENV NODE_ENV=production
ENV PUBLIC_DIR=/app/public
ENV PORT=8080

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD wget -qO- http://localhost:8080/api/healthz || exit 1

CMD ["node", "--max-old-space-size=512", "./dist/index.mjs"]
