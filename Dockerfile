# syntax=docker/dockerfile:1
# Resonance Sensus web app: build the React UI (with the graph snapshot) and serve it with nginx.
# Multi-arch: works on linux/amd64 and linux/arm64 (node/nginx images are multi-arch).
#
# Build:  docker build -t resonance-sensus .
# Run:    docker run --rm -p 8080:80 resonance-sensus   → http://localhost:8080
# Snapshot: app/public/snapshot is baked in at build time; to serve a snapshot
# generated later, mount it over /usr/share/nginx/html/snapshot.

# ── build stage ──────────────────────────────────────────────────────────
FROM node:22-alpine AS web
WORKDIR /src
COPY app/package.json app/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY app/ ./
RUN npm run build

# ── runtime stage ────────────────────────────────────────────────────────
FROM nginx:1.27-alpine AS runtime
COPY --from=web /src/dist /usr/share/nginx/html
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
