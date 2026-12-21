# Ordering API. Build from the REPO ROOT (journey data is in bb_clj_screens/data):
#   docker build -f server/Dockerfile -t ordering-api .
#   docker run -p 4000:4000 -e API_KEY=change-me -v ordering-db:/app/server/data ordering-api
# node:sqlite (built-in) needs Node 22.13+.
FROM node:24-alpine
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
COPY bb_clj_screens/data/ /app/data/
ENV PORT=4000 DATA_DIR=/app/data DB_FILE=/app/server/data/orders.db NODE_ENV=production
EXPOSE 4000
HEALTHCHECK CMD wget -qO- http://localhost:4000/health || exit 1
CMD ["npx", "tsx", "src/index.ts"]
