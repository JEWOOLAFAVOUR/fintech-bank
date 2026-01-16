import app from "./app";
import logger from "./utils/logger";
import { testDatabaseConnection } from "./db/connection";

const PORT = parseInt(process.env.PORT || "3001", 10);
const HOST = "0.0.0.0";

async function start() {
  try {
    // Test database connection before starting
    const dbConnected = await testDatabaseConnection();

    if (!dbConnected) {
      logger.error("❌ Failed to connect to database. Exiting.");
      process.exit(1);
    }

    const server = app.listen(PORT, HOST, () => {
      logger.info(`✅ User Service running`, {
        service: "user-service",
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
  } catch (error: any) {
    logger.error("Failed to start server", { error: error.message });
    process.exit(1);
  }
}

start();
