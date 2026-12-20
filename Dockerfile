# Two stages: build the React app with every package, then run the server
# from a slim image holding only production packages, as a non-root user.

# ---- build ----
FROM node:24-bookworm AS build
WORKDIR /app

ENV SKIP_PREFLIGHT_CHECK=true \
    CI=true \
    NODE_OPTIONS=--max-old-space-size=4096

# Install from the lockfile (npm ci), as CI does: the committed lockfile pins
# a Babel tree that builds; a fresh resolve can break react-scripts 4.
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

COPY . .
RUN npm run build

# Drop test, lint and Storybook packages: the server uses none of them.
RUN npm prune --omit=dev --legacy-peer-deps

# ---- runtime ----
FROM node:24-bookworm-slim
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080

# Everything from the build stage except the source the build already used.
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/build ./build
COPY --chown=node:node server.js app.js ./
COPY --chown=node:node api ./api
COPY --chown=node:node config ./config
COPY --chown=node:node controllers ./controllers
COPY --chown=node:node cron ./cron
COPY --chown=node:node models ./models
COPY --chown=node:node routes ./routes
COPY --chown=node:node services ./services
COPY --chown=node:node utils ./utils

USER node
EXPOSE 8080
CMD ["node", "server.js"]
