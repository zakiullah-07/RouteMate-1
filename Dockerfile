# RouteMate: web app + API in one container (Cloud Run / Railway).
# Build:  docker build -t routemate .
# Run:    docker run -p 8080:8080 --env-file .env.production routemate

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Vite inlines VITE_* variables at build time; pass the restricted browser Maps key as a build arg.
ARG VITE_GOOGLE_MAPS_API_KEY=""
ARG VITE_API_BASE_URL=""
ENV VITE_GOOGLE_MAPS_API_KEY=$VITE_GOOGLE_MAPS_API_KEY VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY supabase/migrations ./supabase/migrations
# Run as the unprivileged "node" user; the app needs no writable disk in production
# (database = Supabase Postgres, KYC files = Supabase Storage).
USER node
EXPOSE 8080
CMD ["node", "dist-server/server.js"]
