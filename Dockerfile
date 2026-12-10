# syntax=docker/dockerfile:1
# Imagen única con la API y la web. Construir: docker build -t modanet .

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci
# Librerías: solo del registro oficial y con integridad sha512 (lockfile), con las firmas de npm válidas
# y, si AUDIT_BLOCK lo pide, sin vulnerabilidades graves conocidas. Si falla, la imagen no se construye y
# el actualizador deja funcionando la versión anterior. DEPS_CHECK=warn solo avisa; off lo desactiva.
ARG DEPS_CHECK=strict
ARG AUDIT_BLOCK=none
COPY deploy/verify-lockfile.mjs deploy/
RUN set -e; \
    if [ "$DEPS_CHECK" != off ]; then \
      lenient=0; [ "$DEPS_CHECK" = warn ] && lenient=1; \
      node deploy/verify-lockfile.mjs package-lock.json || [ "$lenient" = 1 ]; \
      npm audit signatures || [ "$lenient" = 1 ]; \
      if [ "$AUDIT_BLOCK" != none ]; then npm audit --omit=dev --audit-level="$AUDIT_BLOCK" || [ "$lenient" = 1 ]; fi; \
    fi
COPY . .
RUN npm run build
# Base de datos embebida ya creada: arrancar luego necesita mucha menos RAM.
RUN DATA_DIR=/app/seed-data node apps/api/dist/scripts/init-db.js

FROM node:22-bookworm-slim AS runtime
# Versión desplegada, para verla en el panel (la rellena deploy/auto-update.sh).
ARG GIT_SHA=""
ARG BUILD_TIME=""
ENV NODE_ENV=production \
    DATA_DIR=/data \
    PORT=3000 \
    PANEL_PORT=3001 \
    GIT_SHA=$GIT_SHA \
    BUILD_TIME=$BUILD_TIME
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --workspace @modanet/api && npm cache clean --force
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/drizzle apps/api/drizzle
COPY --from=build /app/apps/web/dist apps/web/dist
COPY --from=build --chown=node:node /app/seed-data /data
USER node
VOLUME /data
EXPOSE 3000 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/api/dist/server.js"]
