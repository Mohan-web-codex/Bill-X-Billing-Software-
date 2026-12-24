import { Router } from 'express';
import { z } from 'zod';
import { getEnv } from '../config/env';
import { isRealtimeConfigured, sealStoreStream } from '../lib/realtime';
import { requireAuth, requireStore } from '../middleware/auth';
import { validateRequest } from '../middleware/validate';

const sealBodySchema = z.object({
  stream: z.enum(['invoices', 'stock']),
});

export const realtimeRouter = Router();

realtimeRouter.use(requireAuth, requireStore);

realtimeRouter.get('/status', (_req, res) => {
  const env = getEnv();
  res.status(200).json({
    enabled: isRealtimeConfigured(),
    url: env.NEON_REALTIME_URL ?? null,
    fallback: 'delta-sync',
  });
});

realtimeRouter.post(
  '/seal',
  validateRequest({ body: sealBodySchema }),
  async (req, res, next) => {
    try {
      const env = getEnv();
      const storeId = req.auth!.userProfile.storeId!;
      const { stream } = req.body as z.infer<typeof sealBodySchema>;

      if (!isRealtimeConfigured()) {
        res.status(200).json({
          enabled: false,
          fallback: 'delta-sync',
          sealedQuery: null,
        });
        return;
      }

      const sealedQuery = await sealStoreStream(storeId, stream);
      res.status(200).json({
        enabled: true,
        url: env.NEON_REALTIME_URL,
        stream,
        sealedQuery,
      });
    } catch (err) {
      next(err);
    }
  },
);
