FROM node:22-alpine
WORKDIR /srv
COPY live.js server.js plan.js package.json ./
USER node
ENTRYPOINT ["node", "/srv/server.js"]
