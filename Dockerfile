// syntax=docker/dockerfile:1.7
# One image = API + the Expo web build served at "/". Build once per environment.
#   docker build -t mockpos:staging --build-arg APP_ENV=staging .
#   docker build -t mockpos:prod    --build-arg APP_ENV=production .

# ---- build ----
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
COPY apps/app/package.json apps/app/
COPY e2e/package.json e2e/
RUN npm ci
COPY packages packages
COPY apps/server apps/server
COPY apps/app apps/app
# Baked into the web bundle. Leave empty to use the same origin (the usual case for this image).
ARG APP_ENV=production
ARG EXPO_PUBLIC_API_URL=
ENV APP_ENV=${APP_ENV} EXPO_PUBLIC_API_URL=${EXPO_PUBLIC_API_URL} CI=1 EXPO_NO_TELEMETRY=1
RUN npm run build:web && npm run build:server

# ---- runtime (everything is bundled; no node_modules needed) ----
FROM node:22-alpine AS runtime
ENV NODE_ENV=production PORT=4000 HOST=0.0.0.0 DATABASE_PATH=/data/mockpos.db WEB_DIR=/app/web
WORKDIR /app
# Marks server.js as an ES module (the bundle is ESM).
RUN printf '{"type":"module"}' > package.json
COPY --from=build /repo/apps/server/dist/server.js ./server.js
COPY --from=build /repo/apps/app/dist ./web
RUN mkdir -p /data && chown -R node:node /data /app
USER node
VOLUME ["/data"]
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
