FROM node:24-alpine
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY --chown=node:node server.mjs main.mjs viewer.mjs ./
USER node
CMD ["node","server.mjs"]
