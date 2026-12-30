import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole, requireStore } from '../middleware/auth';
import { validateRequest } from '../middleware/validate';
import { createPresignedDownloadUrl, createPresignedUploadUrl } from '../lib/storage';

const presignUploadSchema = z.object({
  folder: z.enum(['logos', 'products', 'backups']),
  contentType: z.string().trim().min(3).max(100),
  sizeBytes: z.number().int().positive(),
  filename: z.string().trim().min(1).max(200).optional(),
});

const presignDownloadQuerySchema = z.object({
  key: z.string().trim().min(10).max(300),
});

export const storageRouter = Router();

storageRouter.use(requireAuth, requireStore);

storageRouter.post(
  '/presign-upload',
  requireRole('OWNER', 'MANAGER'),
  validateRequest({ body: presignUploadSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const body = req.body as z.infer<typeof presignUploadSchema>;
      const result = await createPresignedUploadUrl({
        storeId,
        folder: body.folder,
        contentType: body.contentType,
        sizeBytes: body.sizeBytes,
        filename: body.filename,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

storageRouter.get(
  '/presign-download',
  validateRequest({ query: presignDownloadQuerySchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const query = req.query as z.infer<typeof presignDownloadQuerySchema>;
      const result = await createPresignedDownloadUrl({
        storeId,
        key: query.key,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);
