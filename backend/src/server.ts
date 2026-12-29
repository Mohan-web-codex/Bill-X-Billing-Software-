import dns from 'node:dns';
import { createApp } from './app';
import { getEnv } from './config/env';
import { logger } from './config/logger';

// Prefer IPv4 DNS results so Windows/cloud runtimes avoid 30s+ IPv6 fallback stalls on Neon endpoints
dns.setDefaultResultOrder('ipv4first');

const env = getEnv();
const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, nodeEnv: env.NODE_ENV },
    `Billix backend listening on port ${env.PORT}`,
  );
});

function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down HTTP server');
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
