FROM node:24-slim AS base
RUN corepack enable
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --prod --frozen-lockfile

# The moves played in openings, from chess-openings-db.
FROM base AS openings
COPY scripts/fetch-openings.ts ./
RUN node fetch-openings.ts openings

# Lc0 runs the Maia engine. It has no Linux download, so it's built here, on the CPU (Eigen).
FROM node:24-slim AS lc0
ARG LC0_VERSION=v0.32.0
RUN apt-get update \
	&& apt-get install -y --no-install-recommends ca-certificates git g++ meson ninja-build pkg-config zlib1g-dev libeigen3-dev \
	&& rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 --branch "$LC0_VERSION" https://github.com/LeelaChessZero/lc0.git /lc0
WORKDIR /lc0
RUN meson setup build --buildtype=release -Dgtest=false -Dnative_arch=false \
	&& ninja -C build lc0 \
	&& strip build/lc0

FROM node:24-slim
COPY --from=lc0 /lc0/build/lc0 /usr/local/bin/lc0
WORKDIR /app
ENV NODE_ENV=production \
	DATABASE_URL=/data/blunderproof.db \
	ENGINES_DIR=/data/engines \
	OPENINGS_DB=/app/openings/openings.sqlite
COPY --from=deps /app/node_modules node_modules
COPY --from=build /app/build build
COPY --from=openings /app/openings openings
COPY package.json ./
COPY drizzle drizzle
VOLUME /data
EXPOSE 3000
HEALTHCHECK CMD node -e "fetch('http://localhost:3000/healthz').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "build"]
