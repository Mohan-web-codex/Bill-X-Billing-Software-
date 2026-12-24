import { Router } from 'express';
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
