import { Router } from 'express';
import { getEnv } from '../config/env';
import { prisma } from '../lib/prisma';

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res) => {
  const startedAt = performance.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    res.status(200).json({
      status: 'ok',
      db: 'connected',
      latencyMs,
      service: 'billix-backend',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    });
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    res.status(503).json({
      status: 'degraded',
      db: 'disconnected',
      latencyMs,
      service: 'billix-backend',
      timestamp: new Date().toISOString(),
      error: err instanceof Error ? err.message : 'Database probe failed',
    });
  }
});

healthRouter.get('/health/ready', async (_req, res) => {
  const startedAt = performance.now();
  const env = getEnv();
  const authConfigured = Boolean(env.NEON_AUTH_JWKS_URL && env.NEON_AUTH_URL);

  try {
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    res.status(200).json({
      ready: true,
      service: 'billix-backend',
      latencyMs,
      checks: {
        db: 'ok',
        auth: authConfigured ? 'configured' : 'test-or-unconfigured',
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    res.status(503).json({
      ready: false,
      service: 'billix-backend',
      latencyMs,
      checks: {
        db: 'failed',
        auth: authConfigured ? 'configured' : 'test-or-unconfigured',
      },
      error: err instanceof Error ? err.message : 'Database readiness check failed',
      timestamp: new Date().toISOString(),
    });
  }
});
