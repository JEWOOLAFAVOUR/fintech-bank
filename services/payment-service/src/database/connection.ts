/**
 * PostgreSQL Connection Pool
 *
 * Manages database connections for Payment Service
 */

import { Pool } from "pg";

export function createPool(): Pool {
  const pool = new Pool({
    user: process.env.DB_USER || "postgres",
    password: process.env.DB_PASSWORD || "password",
    host: process.env.DB_HOST || "localhost",
    port: parseInt(process.env.DB_PORT || "5432"),
    database: process.env.DB_NAME || "payment_checkout",
  });

  pool.on("error", (error: Error) => {
    console.error("Unexpected error on idle client", error);
  });

  return pool;
}
