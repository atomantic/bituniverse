# Build stage for React client
FROM --platform=$BUILDPLATFORM node:26-alpine as client-builder
WORKDIR /app
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# Build stage for Node.js server
FROM --platform=$TARGETPLATFORM node:26-alpine
WORKDIR /app

# Copy server files
COPY --chown=1000:1000 server/ ./server/
COPY --chown=1000:1000 package.json ./

# Copy built client files
COPY --chown=1000:1000 --from=client-builder /app/build ./client/build

# Switch to non-root user
USER 1000

# Expose port
EXPOSE 3233

# Start the server
CMD ["node", "server/index.js"]