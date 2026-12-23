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
      callback(new Error(`Origin ${origin} not allowed by CORS policy`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Idempotency-Key', 'X-Terminal-Id'],
  });
}
