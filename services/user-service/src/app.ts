import express, { Express, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";
import logger from "./utils/logger";
import { requestIdMiddleware } from "./middleware/request-id";
import { errorHandler } from "./middleware/error-handler";
import { testDatabaseConnection } from "./db/connection";
import authRoutes from "./routes/auth.routes";
import userRoutes from "./routes/user.routes";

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

// Routes
app.use("/auth", authRoutes);
app.use("/user", userRoutes);

// Error handling
app.use(errorHandler);

export default app;
