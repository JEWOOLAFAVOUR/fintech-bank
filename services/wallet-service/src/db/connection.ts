/**
 * Database Connection Module
 *
 * Manages PostgreSQL connection pool and provides helper functions
 * for executing queries safely with proper error handling
 */

import { Pool, QueryResult } from "pg";
import * as dotenv from "dotenv";

dotenv.config();

/**
 * Create and export database connection pool
 *
 * Pool benefits:
 * - Reuses connections (faster than creating new ones)
 * - Handles disconnections automatically
 * - Load balances queries across connections
 * - Configurable max/min connections
 */
const pool = new Pool({
  user: process.env.DB_USER || "postgres",
  password: process.env.DB_PASSWORD || "postgres",
  host: process.env.DB_HOST || "localhost",
  port: parseInt(process.env.DB_PORT || "5432", 10),
  database: process.env.DB_NAME || "fintech_bank",
  max: 10, // Max connections in pool
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// Log when pool is ready
pool.on("connect", () => {
  console.log("📊 [Wallet Service] Database pool connected");
});

// Handle pool errors
pool.on("error", (err) => {
  console.error("🔴 [Wallet Service] Unexpected database pool error:", err);
});

/**
 * Execute a query on the connection pool
 *
 * @param query SQL query string
 * @param params Query parameters (prevents SQL injection)
 * @returns Query result
 *
 * Example:
 * await query('SELECT * FROM wallets WHERE user_id = $1', [userId])
 */
export async function query(
  text: string,
  params?: any[],
): Promise<QueryResult> {
  const start = Date.now();
  try {
    const result = await pool.query(text, params);
    const duration = Date.now() - start;

    console.log("[DB Query] Executed in " + duration + "ms", {
      query: text.substring(0, 50) + "...",
      rows: result.rowCount,
    });

    return result;
  } catch (error) {
    console.error("❌ [DB Error]", error);
    throw error;
  }
}

/**
 * Get a client from the pool for manual transaction handling
 *
 * Use when you need:
 * - ACID transactions (BEGIN/COMMIT/ROLLBACK)
 * - Row locking (FOR UPDATE)
 * - Multiple related queries in one unit
 *
 * IMPORTANT: Always call client.release() when done!
 *
 * Example:
 * const client = await getClient();
 * try {
 *   await client.query('BEGIN');
 *   await client.query('UPDATE ...');
 *   await client.query('COMMIT');
 * } catch (e) {
 *   await client.query('ROLLBACK');
 * } finally {
 *   client.release();
 * }
 */
export async function getClient() {
  const client = await pool.connect();
  return client;
}

/**
 * Initialize database (create tables if not exist)
 *
 * Call this once at service startup
 */
export async function initializeDatabase(): Promise<void> {
  try {
    console.log("🔄 [Wallet Service] Initializing database...");

    // Check if wallets table exists
    const result = await query(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_name = 'wallets'
      )`,
    );

    if (!result.rows[0].exists) {
      console.log("📝 [Wallet Service] Creating wallet service tables...");
      // Tables will be created by migration system
      // This is just a check
    } else {
      console.log("✅ [Wallet Service] Wallet tables already exist");
    }
  } catch (error) {
    console.error("❌ [Wallet Service] Database initialization failed:", error);
    throw error;
  }
}

/**
 * Close database pool
 *
 * Call this when shutting down the service
 */
export async function closePool(): Promise<void> {
  await pool.end();
  console.log("📊 [Wallet Service] Database pool closed");
}

export { pool };
