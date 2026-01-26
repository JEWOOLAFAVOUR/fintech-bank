# ============================================================================
# WALLET SERVICE DOCKERFILE
# ============================================================================
# Multi-stage build for wallet-service
# Reduces final image size by ~70%
#
# Stage 1: Build TypeScript
# Stage 2: Runtime (only compiled code, no TS compiler)
# ============================================================================

# ============================================================================
# STAGE 1: BUILD
# ============================================================================
FROM node:18-alpine AS builder

WORKDIR /workspace

# Copy package files (from root monorepo)
COPY package*.json ./

# Copy wallet service specific files
COPY services/wallet-service/package*.json services/wallet-service/
COPY services/wallet-service/tsconfig.json services/wallet-service/
COPY services/wallet-service/src services/wallet-service/src

# Install dependencies
RUN npm install

# Build TypeScript to JavaScript
WORKDIR /workspace/services/wallet-service
RUN npm run build

# ============================================================================
# STAGE 2: RUNTIME
# ============================================================================
FROM node:18-alpine

WORKDIR /app

# Copy package files
COPY --from=builder /workspace/services/wallet-service/package*.json ./

# Install ONLY production dependencies (no devDependencies)
RUN npm install --omit=dev

# Copy compiled JavaScript from builder
COPY --from=builder /workspace/services/wallet-service/dist ./dist

# Copy migrations
COPY services/wallet-service/migrations ./migrations

# Create non-root user for security
RUN addgroup -g 1000 wallet && adduser -D -u 1000 -G wallet wallet
USER wallet

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3002/health', (r) => {if (r.statusCode !== 200) throw new Error(r.statusCode)})"

# Expose port
EXPOSE 3002

# Start service
CMD ["node", "dist/app.js"]
