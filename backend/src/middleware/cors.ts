import cors from 'cors';
import { getAllowedOrigins } from '../config/env';

export function createCorsMiddleware() {
  const allowedOrigins = new Set(getAllowedOrigins());

  return cors({
    origin(origin, callback) {
      // Allow same-origin / server-to-server / curl without Origin header
      if (!origin) {
        callback(null, true);
        return;
      }
      if (allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      if (
        process.env.ALLOW_VERCEL_PREVIEWS === 'true' &&
        /^https:\/\/[a-z0-9-]+-billix[a-z0-9-]*\.vercel\.app$/i.test(origin)
      ) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} not allowed by CORS policy`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Idempotency-Key',
      'X-Terminal-Id',
      'X-Request-Id',
    ],
    exposedHeaders: [
      'X-Request-Id',
      'X-Response-Time',
      'Server-Timing',
      'RateLimit',
      'RateLimit-Policy',
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
    ],
  });
}
