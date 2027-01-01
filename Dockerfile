FROM node:22-alpine

WORKDIR /app

RUN apk add --no-cache python3 make g++

COPY package*.json ./
RUN npm ci

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

ENV NODE_ENV=production
ENV PORT=3460
# Listen inside the container; VERISLIM_API_KEY is then required
ENV HOST=0.0.0.0
ENV VERISLIM_DB_PATH=/data/verislim.db

VOLUME ["/data"]
EXPOSE 3460

CMD ["node", "dist/cli.js", "serve"]
