import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { logger } from './config/logger';
import { createCorsMiddleware } from './middleware/cors';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiRateLimiter } from './middleware/rateLimit';
import { authRouter } from './routes/auth';
import { healthRouter } from './routes/health';
import { realtimeRouter } from './routes/realtime';
import { staffRouter } from './routes/staff';
import { storageRouter } from './routes/storage';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(createCorsMiddleware());
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(pinoHttp({ logger }));
  app.use('/api', apiRateLimiter);

  app.use('/api', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/storage', storageRouter);
  app.use('/api/realtime', realtimeRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
