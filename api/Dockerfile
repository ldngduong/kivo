# syntax=docker/dockerfile:1

# --- build -------------------------------------------------------------------
# Node 24 is the active LTS line.
FROM node:24-alpine AS build
WORKDIR /app
ENV NODE_ENV=development

# Prisma only reads DATABASE_URL to resolve the datasource; `generate` never
# connects. A placeholder keeps the build independent of deployment secrets.
ARG DATABASE_URL="postgresql://build:build@localhost:5432/build?schema=public"
ENV DATABASE_URL=$DATABASE_URL

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY prisma ./prisma
COPY prisma7.config.ts ./
COPY src ./src

RUN npx prisma generate \
 && npm run build

# --- tools -------------------------------------------------------------------
# Same tree as `build`, with dev dependencies, for `prisma migrate deploy` and
# `prisma db seed` as controlled deployment steps (compose profile "tools").
FROM build AS tools
ENV NODE_ENV=production
CMD ["npx", "prisma", "migrate", "deploy"]

# --- runtime -----------------------------------------------------------------
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3002

RUN addgroup -S app && adduser -S app -G app

COPY --from=build --chown=app:app /app/package.json ./package.json
# Production dependencies only: no TS compiler, no test tooling.
COPY --from=build --chown=app:app /app/node_modules ./node_modules
RUN npm prune --omit=dev

COPY --from=build --chown=app:app /app/dist ./dist
# Migrations are applied as a controlled deployment step, so the schema and
# config ship with the image.
COPY --from=build --chown=app:app /app/prisma ./prisma
COPY --from=build --chown=app:app /app/prisma7.config.ts ./prisma7.config.ts

USER app
EXPOSE 3002

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3002)+'/api/v1/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/main.js"]
