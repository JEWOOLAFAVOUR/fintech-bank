/**
 * Wallet Service - Main Application
 *
 * Entry point for the wallet microservice
 * Handles all wallet operations: create, transfer, convert, history
 *
 * Port: 3002
 * Database: PostgreSQL (shared fintech_bank database)
 */

import express, { Application, Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import * as dotenv from "dotenv";
import { v4 as uuidv4 } from "uuid";
import { pool, initializeDatabase, closePool } from "./db/connection";
import { createWalletRoutes } from "./routes/wallet.routes";

// Load environment variables
dotenv.config();

// ============================================================================
// EXPRESS APP SETUP
// ============================================================================

const app: Application = express();
const PORT = process.env.PORT || 3002;

// ============================================================================
// MIDDLEWARE
// ============================================================================

/**
 * Request ID middleware
 * Generates unique ID for each request for tracing logs
 */
app.use((req: Request, _res: Response, next: NextFunction) => {
  req.requestId = uuidv4();
  console.log(`📨 [${req.requestId}] ${req.method} ${req.path}`);
  next();
});

/**
 * Security middleware
 * Sets HTTP headers to prevent common attacks
 */
app.use(helmet());

/**
 * CORS middleware
 * Allow requests from API Gateway
 */
app.use(
  cors({
    origin: process.env.API_GATEWAY_URL || "http://localhost:3000",
    credentials: true,
  }),
);

/**
 * Parse JSON request bodies
 */
app.use(express.json());

/**
 * Authentication middleware
 * Verify JWT token from API Gateway
 *
 * In production: API Gateway handles auth and forwards verified user info
 * For local testing: Use development mode that accepts any auth header
 */
app.use((req: Request, _res: Response, next: NextFunction) => {
  // In production, this comes from API Gateway
  // For now, extract from Authorization header if present
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith("Bearer ")) {
    // Token extracted from Bearer scheme
    // In real system: verify JWT here
    // For dev: just extract user info from token claims
    try {
      // Placeholder: API Gateway will handle this
      req.user = {
        id: (req.headers["x-user-id"] as string) || uuidv4(),
        email: (req.headers["x-user-email"] as string) || "user@example.com",
      };
    } catch {
      // Token invalid - let routes handle auth
    }
  }

  next();
});

// ============================================================================
// HEALTH CHECK ENDPOINT
// ============================================================================

/**
 * GET /health
 * Service health check
 *
 * Returns:
 * - status: ok/error
 * - timestamp: current time
 * - service: wallet-service
 *
 * Used by:
 * - Docker Compose health checks
 * - Load balancers
 * - Monitoring systems
 */
app.get('/health', async (_req: Request, res: Response) => {
  try {
    // Quick database query to verify connectivity
    const result = await pool.query("SELECT 1 as ok");

    res.status(200).json({
      status: "ok",
      service: "wallet-service",
      timestamp: new Date().toISOString(),
      database: result.rows[0].ok === 1 ? "connected" : "disconnected",
    });
  } catch (error) {
    res.status(503).json({
      status: "error",
      service: "wallet-service",
      timestamp: new Date().toISOString(),
      error: "Database connection failed",
    });
  }
});

/**
 * GET /ready
 * Readiness check
 *
 * Returns 200 only when service is ready to accept traffic
 */
app.get('/ready', async (_req: Request, res: Response) => {
  try {
    await pool.query("SELECT 1");
    res.status(200).json({ ready: true });
  } catch {
    res.status(503).json({ ready: false });
  }
});

// ============================================================================
// ROUTES
// ============================================================================

/**
 * Mount wallet routes
 * All routes start with /wallets
 *
 * Examples:
 * POST /wallets - Create wallet
 * GET /wallets - Get all wallets
 * GET /wallets/NGN - Get NGN wallet
 * POST /wallets/transfer - Transfer money
 * POST /wallets/convert - Convert currency
 * GET /wallets/NGN/transactions - Transaction history
 */
app.use("/wallets", createWalletRoutes(pool));

// ============================================================================
// ERROR HANDLING
// ============================================================================

/**
 * 404 Not Found handler
 * Called when no route matches the request
 */
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    statusCode: 404,
    message: `Endpoint not found: ${_req.method} ${_req.path}`,
    code: "ENDPOINT_NOT_FOUND",
  });
});

/**
 * Global error handler
 * Catches errors from routes and middleware
 * 
 * Should be last middleware
 */
app.use((error: any, req: Request, res: Response, _next: NextFunction) => {
  console.error('❌ [Error Handler]', error);

  res.status(error.statusCode || 500).json({
    statusCode: error.statusCode || 500,
    message: error.message || 'Internal server error',
    code: error.code || 'INTERNAL_ERROR',
    requestId: req.requestId,
  });
});

// ============================================================================
// GRACEFUL SHUTDOWN
// ============================================================================

/**
 * Handle SIGTERM signal
 * (Kubernetes sends this when killing pod)
 */
process.on("SIGTERM", async () => {
  console.log("🛑 [Wallet Service] Received SIGTERM, shutting down gracefully");
  await closePool();
  process.exit(0);
});

/**
 * Handle SIGINT signal
 * (Ctrl+C in terminal)
 */
process.on("SIGINT", async () => {
  console.log("🛑 [Wallet Service] Received SIGINT, shutting down gracefully");
  await closePool();
  process.exit(0);
});

// ============================================================================
// SERVER STARTUP
// ============================================================================

/**
 * Start the server
 */
async function start() {
  try {
    console.log("🚀 [Wallet Service] Starting...");

    // Initialize database
    await initializeDatabase();

    // Start listening
    app.listen(PORT, () => {
      console.log(
        `✅ [Wallet Service] Listening on port ${PORT} | http://localhost:${PORT}`,
      );
      console.log(
        `📊 Database: ${process.env.DB_HOST || "localhost"}:${process.env.DB_PORT || 5432}`,
      );
      console.log(`🔐 Auth: JWT validation via API Gateway`);
    });
  } catch (error) {
    console.error("❌ [Wallet Service] Startup failed:", error);
    process.exit(1);
  }
}

// Run the server
start();

export default app;
