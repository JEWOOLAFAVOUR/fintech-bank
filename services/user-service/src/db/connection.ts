import pkg from 'pg';
import logger from '../utils/logger';

const { Pool } = pkg;

/**
 * Database Connection Pool
 * Why connection pool?
 * - Creates multiple connections to DB
 * - Reuses them (don't create new connection per request)
 * - Improves performance
 * - Handles connection failures
 */
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20, // Maximum 20 connections
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// Log pool events
pool.on('error', (err) => {
  logger.error('Unexpected error on idle client', { error: err.message });
});

pool.on('connect', () => {
  logger.debug('New database connection established');
});

/**
 * Test database connection
 */
export async function testDatabaseConnection(): Promise<boolean> {
  try {
    const client = await pool.connect();
    const result = await client.query('SELECT NOW()');
    client.release();
    logger.info('✅ Database connection successful');
    return true;
  } catch (error: any) {
    logger.error('❌ Database connection failed', { error: error.message });
    return false;
  }
}

/**
 * Query helper
 * Usage: const rows = await query('SELECT * FROM users WHERE id = $1', [userId])
 */
export async function query(text: string, params: any[] = []) {
  const start = Date.now();
  try {
    const result = await pool.query(text, params);
    const duration = Date.now() - start;
    
    // Log slow queries (>100ms)
    if (duration > 100) {
      logger.warn('Slow query detected', {
        query: text.substring(0, 100),
        duration,
        params: params.length,
      });
    }
    
    return result.rows;
  } catch (error: any) {
    logger.error('Database query failed', {
      error: error.message,
      query: text.substring(0, 100),
    });
    throw error;
  }
}

/**
 * Transaction helper
 * Usage:
 * await transaction(async (client) => {
 *   await client.query('INSERT INTO users...');
 *   await client.query('INSERT INTO wallets...');
 * })
 */
export async function transaction(callback: (client: any) => Promise<void>) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await callback(client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export { pool };
