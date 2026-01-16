import app from "./app";
import logger from "./utils/logger";

const PORT = parseInt(process.env.PORT || "3000", 10);
const HOST = "0.0.0.0"; // Listen on all interfaces (important for Docker)

const server = app.listen(PORT, HOST, () => {
  logger.info(`✅ API Gateway running`, {
    service: "api-gateway",
    port: PORT,
    host: HOST,
    environment: process.env.NODE_ENV || "development",
  });
});

// Graceful shutdown
process.on("SIGTERM", () => {
  logger.info("SIGTERM received, shutting down gracefully");
  server.close(() => {
    logger.info("Server closed");
    process.exit(0);
  });
});

process.on("SIGINT", () => {
  logger.info("SIGINT received, shutting down gracefully");
  server.close(() => {
    logger.info("Server closed");
    process.exit(0);
  });
});

// Handle uncaught exceptions
process.on("uncaughtException", (error) => {
  logger.error("Uncaught Exception", {
    error: error.message,
    stack: error.stack,
  });
  process.exit(1);
});

// Handle unhandled promise rejections
process.on("unhandledRejection", (reason, promise) => {
  logger.error("Unhandled Rejection", { reason });
  process.exit(1);
});
