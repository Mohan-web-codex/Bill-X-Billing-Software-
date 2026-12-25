import type { NextFunction, Request, Response } from 'express';
import { getEnv } from '../config/env';

export function responseTimingMiddleware(req: Request, res: Response, next: NextFunction): void {
  const startedAt = performance.now();
  const originalWriteHead = res.writeHead.bind(res);
  let stamped = false;

  res.writeHead = ((...args: Parameters<Response['writeHead']>) => {
    if (!stamped && !res.headersSent) {
      stamped = true;
      const totalMs = Math.max(0.1, Number((performance.now() - startedAt).toFixed(2)));
      res.setHeader('X-Response-Time', `${totalMs}ms`);

      const isProd = getEnv().NODE_ENV === 'production';
      if (!isProd || process.env.ENABLE_SERVER_TIMING === 'true') {
        const metrics: string[] = [`total;dur=${totalMs}`];
        if (typeof res.locals.dbDurMs === 'number') {
          metrics.unshift(`db;dur=${res.locals.dbDurMs}`);
        }
        res.setHeader('Server-Timing', metrics.join(', '));
      }
    }
    return originalWriteHead(...args);
  }) as Response['writeHead'];

  next();
}
