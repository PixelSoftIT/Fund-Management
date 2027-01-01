// Loads the Dhamma Sarana Temple sample data:  npm run seed
// Clears the sample tables first, so it is safe to run again. User accounts are never touched.
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { config, validateConfig } from './config';
import { buildPoolOptions, ensureSchema, closePool } from './db';

async function main() {
  validateConfig();
  await ensureSchema();
  await closePool();
  const sql = fs.readFileSync(path.join(__dirname, '..', 'seed', 'dhamma-sarana-temple-seed.sql'), 'utf8');
  const { typeCast: _ignored, ...opts } = buildPoolOptions() as any;
  const conn = await mysql.createConnection({ ...opts, multipleStatements: true });
  try {
    await conn.query(sql);
    console.log('Sample data loaded. Refresh the admin console.');
  } finally {
    await conn.end();
  }
}

main().catch(e => { console.error('Loading the sample data failed:', e.message ?? e); process.exit(1); });
void config;
