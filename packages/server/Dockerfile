# AgentCity team server (self-hosted). Build from the repository root:
#   docker build -f packages/server/Dockerfile -t agentcity-server .
# Configuration: environment variables (see apps/docs/src/servidor.md). Data: volume /data.

FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter "@agent-city/server..." build \
 && pnpm --filter @agent-city/server deploy --prod --legacy /out

FROM node:22-slim
ENV NODE_ENV=production \
    AGENTCITY_SERVER_DATA=/data \
    AGENTCITY_SERVER_PORT=8443 \
    AGENTCITY_SERVER_HOST=0.0.0.0
WORKDIR /app
COPY --from=build /out ./
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8443
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.AGENTCITY_SERVER_PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/bin.js"]
