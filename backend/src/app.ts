import compression from 'compression';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { logger } from './config/logger';
import { createCorsMiddleware } from './middleware/cors';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiRateLimiter } from './middleware/rateLimit';
import { requestIdMiddleware } from './middleware/requestId';
import {
  hppQueryGuard,
  requireJsonContentType,
  securityHeadersMiddleware,
} from './middleware/security';
import { responseTimingMiddleware } from './middleware/timing';
import { analyticsRouter } from './routes/analytics';
import { authRouter } from './routes/auth';
import { categoriesRouter } from './routes/categories';
import { customersRouter } from './routes/customers';
import { healthRouter } from './routes/health';
import { heldCartsRouter } from './routes/heldCarts';
import { inventoryRouter } from './routes/inventory';
import { invoicesRouter } from './routes/invoices';
import { printersRouter } from './routes/printers';
import { productsRouter } from './routes/products';
import { realtimeRouter } from './routes/realtime';
import { settingsRouter } from './routes/settings';
import { shiftsRouter } from './routes/shifts';
import { staffRouter } from './routes/staff';
import { storageRouter } from './routes/storage';
import { storeRouter } from './routes/store';
import { syncRouter } from './routes/sync';
import { receiptTemplatesRouter } from './routes/templates';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('etag', 'weak');
  app.set('trust proxy', 1);
  app.use(requestIdMiddleware);
  app.use(responseTimingMiddleware);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'"],
          scriptSrcAttr: ["'none'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
        },
      },
    }),
  );
  app.use(securityHeadersMiddleware);
  app.use(
    compression({
      threshold: 512,
      filter: (req, res) => {
        if (req.path.startsWith('/api/realtime') || req.headers.accept === 'text/event-stream') {
          return false;
        }
        return compression.filter(req, res);
      },
    }),
  );
  app.use(createCorsMiddleware());
  app.use(cookieParser());
  app.use(hppQueryGuard);
  app.use(requireJsonContentType);
  app.use('/api/settings/backup/import', express.json({ limit: '5mb' }));
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '2mb' }));
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.requestId || 'unknown',
    }),
  );
  app.use('/api', apiRateLimiter);

  app.use('/api', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/store', storeRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/categories', categoriesRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/inventory', inventoryRouter);
  app.use('/api/invoices', invoicesRouter);
  app.use('/api/held-carts', heldCartsRouter);
  app.use('/api/shifts', shiftsRouter);
  app.use('/api/customers', customersRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/sync', syncRouter);
  app.use('/api/printers', printersRouter);
  app.use('/api/receipt-templates', receiptTemplatesRouter);
  app.use('/api/storage', storageRouter);
  app.use('/api/realtime', realtimeRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
