import dns from 'node:dns';
import net from 'node:net';
import { createApp } from './app';
import { getEnv } from './config/env';
import { logger } from './config/logger';
import { prisma } from './lib/prisma';

// Use Node Happy Eyeballs (auto-select IPv4/IPv6 family) so both IPv4-only and IPv6-only networks connect quickly
dns.setDefaultResultOrder('verbatim');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(true);
}
if (typeof net.setDefaultAutoSelectFamilyAttemptTimeout === 'function') {
  net.setDefaultAutoSelectFamilyAttemptTimeout(500);
}

const env = getEnv();
const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, nodeEnv: env.NODE_ENV },
    `Billix backend listening on port ${env.PORT}`,
  );
});

let shuttingDown = false;

function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down HTTP server & disconnecting Prisma');

  const forceTimer = setTimeout(() => {
    logger.warn('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 8000);
  forceTimer.unref();

  server.close(async () => {
    try {
      await prisma.$disconnect();
      logger.info('HTTP server and database pool closed');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'Error during database disconnect');
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
