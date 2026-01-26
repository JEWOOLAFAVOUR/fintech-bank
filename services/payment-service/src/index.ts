/**
 * Payment Service Server
 *
 * Entry point for the Payment Service
 * Starts HTTP server on port 3003
 */

import { createApp } from "./app";
import { createPool } from "./database/connection";

async function start() {
  try {
    console.log("🚀 Starting Payment Service...");

    // ==========================================
    // Create Database Pool
    // ==========================================

    const pool = createPool();
    console.log("✅ Database pool created");

    // ==========================================
    // Test Database Connection
    // ==========================================

    await pool.query("SELECT 1");
    console.log("✅ Database connected");

    // ==========================================
    // Create Express App
    // ==========================================

    const app = createApp(pool);
    console.log("✅ Express app initialized");

    // ==========================================
    // Start HTTP Server
    // ==========================================

    const PORT = process.env.PORT || 3003;
    app.listen(PORT, () => {
      console.log(`✅ Payment Service running on port ${PORT}`);
      console.log(`📍 Health check: http://localhost:${PORT}/health`);
    });
  } catch (error) {
    console.error("❌ Failed to start Payment Service:", error);
    process.exit(1);
  }
}

start();
