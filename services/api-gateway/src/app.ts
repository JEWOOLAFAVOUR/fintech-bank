import express, { Express, Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";
import logger from "./utils/logger";
import { authMiddleware, optionalAuthMiddleware } from "./middleware/auth";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { requestIdMiddleware } from "./middleware/request-id";

// Load environment variables
dotenv.config();

const app: Express = express();

// ============================================
// MIDDLEWARE SETUP
// ============================================

// Request ID (must be first)
app.use(requestIdMiddleware);

/**
 * Helmet: Security headers
 * Sets HTTP headers for security:
 * - Content-Security-Policy (prevent XSS)
 * - X-Frame-Options (prevent clickjacking)
 * - X-Content-Type-Options (prevent MIME sniffing)
 */
app.use(helmet());

/**
 * CORS: Allow requests from trusted origins
 * In production: only allow your frontend domain
 * In dev: allow localhost
 */
app.use(
  cors({
    origin: [
      "http://localhost:3000",
      "http://localhost:3001",
      "http://127.0.0.1:3000",
    ],
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Request-ID"],
  })
);

// Parse JSON bodies
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));

// ============================================
// ROUTES
// ============================================

/**
 * Health Check Route
 * Used by Docker/Kubernetes to verify service is alive
 * Returns: { status: "ok", timestamp: ... }
 */
app.get("/health", (req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "api-gateway",
    timestamp: new Date().toISOString(),
  });
});

/**
 * Public Routes (No authentication required)
 */
app.post(
  "/api/auth/register",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Forward to User Service
      const response = await forwardRequest(
        "POST",
        `${process.env.USER_SERVICE_URL || "http://localhost:3001"}/auth/register`,
        req.body,
        req
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      next(error);
    }
  }
);

app.post(
  "/api/auth/login",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const response = await forwardRequest(
        "POST",
        `${process.env.USER_SERVICE_URL || "http://localhost:3001"}/auth/login`,
        req.body,
        req
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * Protected Routes (Require authentication)
 * All routes below require valid JWT token
 */
app.use("/api/protected", authMiddleware);

app.get(
  "/api/protected/profile",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const response = await forwardRequest(
        "GET",
        `${process.env.USER_SERVICE_URL || "http://localhost:3001"}/profile`,
        {},
        req
      );
      res.status(response.status).json(response.data);
    } catch (error) {
      next(error);
    }
  }
);

// ============================================
// ERROR HANDLING (Must be at the end)
// ============================================

app.use(notFoundHandler);
app.use(errorHandler);

/**
 * Helper function to forward requests to other services
 * This is how API Gateway communicates with microservices
 */
async function forwardRequest(
  method: string,
  url: string,
  data: any,
  req: Request
) {
  try {
    const axios = (await import("axios")).default;
    const response = await axios({
      method,
      url,
      data,
      headers: {
        "X-Request-ID": req.requestId,
        "X-User-ID": req.user?.user_id,
        Authorization: req.headers.authorization,
      },
    });
    return { status: response.status, data: response.data };
  } catch (error: any) {
    logger.error("Service call failed", {
      requestId: req.requestId,
      method,
      url,
      error: error.message,
    });
    throw {
      statusCode: error.response?.status || 500,
      message: error.response?.data?.error || "Service unavailable",
    };
  }
}

export default app;
