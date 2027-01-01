import { createApp } from './app';
import { bootstrap } from './bootstrap';
import { config, validateConfig } from './config';
import { closePool } from './db';

async function main() {
  validateConfig();
  await bootstrap();
  const app = createApp();
  const server = app.listen(config.port, '0.0.0.0', () => console.log(`Community Giving API listening on port ${config.port}`));
  const stop = () => { server.close(() => closePool().finally(() => process.exit(0))); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch(err => { console.error('Failed to start:', err); process.exit(1); });
