FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY ui ./ui
COPY public ./public

RUN npm run build && chown -R node:node /app

USER node

ENV HOST=0.0.0.0 \
    PORT=3190 \
    KAABO_NETWORK=testnet \
    KAABO_TRUST_PROXY=1

EXPOSE 3190

HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3190/healthz >/dev/null || exit 1

CMD ["node", "src/server.js"]
