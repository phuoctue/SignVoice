# Cloud TEST image (Render Free): backend API + Next.js website in one container, no AI service.
# Database must be Atlas signvoice_test; see docs/DEPLOY_RENDER_TEST.md and backend/scripts/start-render-test.cjs.
# One base for every stage: argon2/Next/sharp native binaries built here must match the runtime libc.
ARG NODE_IMAGE=node:22-alpine

FROM ${NODE_IMAGE} AS web
WORKDIR /src
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
COPY package.json package-lock.json ./
COPY packages/api-client/package.json packages/api-client/
COPY apps/website/package.json apps/website/
RUN npm ci --no-audit --no-fund
COPY packages/api-client packages/api-client
COPY apps/website apps/website
# Website reads the shared caption-region profile (R4B answer masks).
COPY backend/src/config/presentation-caption-regions.json backend/src/config/
COPY android/app/hand-model/assets/hand_landmarker.task android/app/hand-model/assets/
RUN npm run build --workspace @signvoice/api-client && npm run build --workspace @signvoice/website

FROM ${NODE_IMAGE} AS api
WORKDIR /src/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY backend/tsconfig.json ./
COPY backend/src src
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS sign-template-assets
WORKDIR /context
COPY . .
RUN mkdir -p /templates && if [ -d deploy/sign-templates ]; then cp -R deploy/sign-templates/. /templates/; fi && find /templates -type f -exec chmod 0444 {} + && find /templates -type d -exec chmod 0555 {} +

FROM ${NODE_IMAGE}
WORKDIR /app
COPY --from=sign-template-assets /templates/ /app/.runtime/sign-templates/
ENV CAMERA_TEMPLATE_DIR=/app/.runtime/sign-templates
ENV NODE_ENV=test DEPLOY_TARGET=render-test NEXT_TELEMETRY_DISABLED=1 PORT=10000 NEXT_INTERNAL_PORT=3004
# Standalone output keeps the monorepo layout: /app/apps/website/server.js + traced /app/node_modules.
COPY --from=web /src/apps/website/.next/standalone ./
COPY --from=web /src/apps/website/.next/static apps/website/.next/static
COPY --from=web /src/apps/website/public apps/website/public
COPY --from=api /src/backend/node_modules backend/node_modules
COPY --from=api /src/backend/dist backend/dist
COPY backend/package.json backend/
# Dictionary media (only files the test DB references), root-owned and read-only for user node.
COPY deploy/sign-library-media .runtime/sign-library-media
COPY backend/scripts/start-render-test.cjs backend/scripts/test-atlas-target.cjs \
     backend/scripts/test-dns-fallback.cjs backend/scripts/test-website.cjs backend/scripts/
# Code stays root-owned (read-only for the app); only caches/uploads are writable and are lost on restart.
# chown is not recursive: .runtime/sign-library-media stays root-owned.
RUN mkdir -p apps/website/.next/cache .runtime && chown node:node apps/website/.next/cache .runtime
USER node
EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "backend/scripts/start-render-test.cjs"]
