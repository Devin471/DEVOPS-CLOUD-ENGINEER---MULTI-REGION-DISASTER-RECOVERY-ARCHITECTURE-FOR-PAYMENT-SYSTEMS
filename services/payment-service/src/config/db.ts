import { Pool } from 'pg';
import logger from '../utils/logger';

const connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/paysecure';

const pool = new Pool({
  connectionString,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

pool.on('error', (err) => {
  logger.error('Unexpected error on idle database client', { error: err.message });
});

export const query = async (text: string, params?: any[]) => {
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    logger.debug('Executed query', { text, duration, rows: res.rowCount });
    return res;
  } catch (err: any) {
    logger.error('Database query error', { text, error: err.message });
    throw err;
  }
};

export const checkDatabaseHealth = async (): Promise<boolean> => {
  try {
    const res = await pool.query('SELECT 1');
    return res.rowCount === 1;
  } catch (err) {
    return false;
  }
};

export default pool;
