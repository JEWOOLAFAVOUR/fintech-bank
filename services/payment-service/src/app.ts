/**
 * Payment Service Application
 *
 * Port: 3003
 * Responsibilities:
 * - Process payments with external providers
 * - Manage payment methods
 * - Handle webhooks
 * - Track payment history
 */

import express, { Request, Response, NextFunction, Express } from "express";
import cors from "cors";
import { Pool } from "pg";
import {
  createPaymentRoutes,
  createWebhookRoutes,
} from "./routes/payment.routes";

export function createApp(pool: Pool): Express {
  const app = express();

  // ==========================================
  // Middleware
  // ==========================================

  // CORS - Allow requests from API Gateway
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN || "http://localhost:3000",
      credentials: true,
    }),
  );

  // Body Parser - Parse JSON requests
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ limit: "10mb", extended: true }));

  // Raw Body Middleware for Webhooks
  // Store raw body for webhook signature verification
  app.use((req: any, _res: Response, next: NextFunction) => {
    let data = "";
    req.on("data", (chunk: Buffer) => {
      data += chunk;
    });
    req.on("end", () => {
      req.rawBody = data;
      next();
    });
  });

  // Request Logging
  app.use((req: Request, _res: Response, next: NextFunction) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
  });

  // ==========================================
  // Health Check
  // ==========================================

  app.get("/health", async (_req: Request, res: Response): Promise<void> => {
    try {
      // Check database connectivity
      await pool.query("SELECT 1");

      res.status(200).json({
        service: "payment-service",
        status: "healthy",
        port: process.env.PORT || 3003,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      res.status(503).json({
        service: "payment-service",
        status: "unhealthy",
        error: "Database connection failed",
      });
    }
  });

  // ==========================================
  // Routes
  // ==========================================

  // Payment Routes (Protected)
  app.use("/payments", createPaymentRoutes(pool));

  // Webhook Routes (Public)
  app.use("/webhooks", createWebhookRoutes(pool));

  // ==========================================
  // 404 Handler
  // ==========================================

  app.use((_req: Request, res: Response): void => {
    res.status(404).json({
      success: false,
      error: "Endpoint not found",
    });
  });

  // ==========================================
  // Error Handler
  // ==========================================

  app.use(
    (error: any, _req: Request, res: Response, _next: NextFunction): void => {
      console.error("[ERROR]", error);

      res.status(error.status || 500).json({
        success: false,
        error: error.message || "Internal server error",
      });
    },
  );

  return app;
}
