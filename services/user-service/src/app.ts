import express, { Express, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";
import logger from "./utils/logger";
import { requestIdMiddleware } from "./middleware/request-id";
import { errorHandler } from "./middleware/error-handler";
import { UserController } from "./controllers/user.controller";
import { testDatabaseConnection } from "./db/connection";

dotenv.config();

const app: Express = express();

// Middleware
app.use(requestIdMiddleware);
app.use(helmet());
app.use(cors());
app.use(express.json());

// Health check
app.get("/health", async (req: Request, res: Response) => {
  const dbConnected = await testDatabaseConnection();

  res.json({
    status: dbConnected ? "ok" : "degraded",
    service: "user-service",
    database: dbConnected ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

// Auth routes
app.post("/auth/register", UserController.register);
app.post("/auth/login", UserController.login);

// Protected routes (require user ID from gateway)
app.get("/profile", (req: Request, res: Response, next) => {
  // Check if user was passed from API Gateway
  if (!req.user?.user_id && !req.headers["x-user-id"]) {
    return res.status(401).json({
      error: "Missing user context",
      code: "NO_USER_CONTEXT",
    });
  }

  // Set user from header if not in req.user
  if (!req.user?.user_id && req.headers["x-user-id"]) {
    req.user = { user_id: req.headers["x-user-id"] as string };
  }

  UserController.getProfile(req, res, next);
});

app.post("/kyc/verify", (req: Request, res: Response, next) => {
  if (!req.user?.user_id && !req.headers["x-user-id"]) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (!req.user?.user_id && req.headers["x-user-id"]) {
    req.user = { user_id: req.headers["x-user-id"] as string };
  }

  UserController.verifyKYC(req, res, next);
});

// Error handling
app.use(errorHandler);

export default app;
