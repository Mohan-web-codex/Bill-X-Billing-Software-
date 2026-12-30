import crypto from 'node:crypto';
import argon2 from 'argon2';
import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { idParamSchema, staffProfileCreateSchema, staffProfileUpdateSchema } from '@billix/shared';
import { invalidateUserProfileCache } from '../lib/cache';
import { recordSecurityAudit } from '../lib/audit';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole, requireStore } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateRequest } from '../middleware/validate';
import { sanitizeText } from '../utils/sanitize';
import { toUserProfileDTO } from './auth';

export const staffRouter = Router();

staffRouter.use(requireAuth, requireStore, requireRole(UserRole.OWNER, UserRole.MANAGER));

staffRouter.get('/', async (req, res, next) => {
  try {
    const storeId = req.auth!.userProfile.storeId!;
    const staff = await prisma.userProfile.findMany({
      where: { storeId },
      orderBy: { createdAt: 'asc' },
    });
    res.status(200).json({ staff: staff.map(toUserProfileDTO) });
  } catch (err) {
    next(err);
  }
});

staffRouter.post(
  '/',
  validateRequest({ body: staffProfileCreateSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const body = req.body as {
        email: string;
        name: string;
        role: 'MANAGER' | 'CASHIER';
        managerPin?: string;
      };

      if (body.role === 'MANAGER' && actor.role !== UserRole.OWNER) {
        throw new AppError(403, 'FORBIDDEN', 'Only store owners can add Manager accounts');
      }

      const cleanEmail = body.email.trim().toLowerCase();
      const existing = await prisma.userProfile.findUnique({ where: { email: cleanEmail } });
      if (existing) {
        throw new AppError(409, 'EMAIL_EXISTS', 'A user profile with this email already exists');
      }

      const managerPinHash =
        body.managerPin && body.role === 'MANAGER'
          ? await argon2.hash(body.managerPin, { type: argon2.argon2id })
          : null;

      const created = await prisma.userProfile.create({
        data: {
          authUserId: `pending-${crypto.randomUUID()}`,
          email: cleanEmail,
          name: sanitizeText(body.name, 100),
          role: body.role as UserRole,
          storeId,
          managerPinHash,
        },
      });

      invalidateUserProfileCache(created.authUserId, created.id);
      void recordSecurityAudit({
        storeId,
        actorProfileId: actor.id,
        action: 'STAFF_CREATED',
        resourceType: 'UserProfile',
        resourceId: created.id,
        req,
        metadata: { role: created.role, targetEmail: created.email },
      });
      res.status(201).json({ staff: toUserProfileDTO(created) });
    } catch (err) {
      next(err);
    }
  },
);

staffRouter.patch(
  '/:id',
  validateRequest({ params: idParamSchema, body: staffProfileUpdateSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const { id } = req.params as { id: string };
      const body = req.body as {
        name?: string;
        role?: 'MANAGER' | 'CASHIER';
        managerPin?: string | null;
      };

      const target = await prisma.userProfile.findFirst({
        where: { id, storeId },
      });
      if (!target) {
        throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff profile not found in this store');
      }
      if (target.role === UserRole.OWNER) {
        throw new AppError(403, 'FORBIDDEN', 'Owner role cannot be modified via staff endpoint');
      }
      if (actor.role !== UserRole.OWNER && (body.role === 'MANAGER' || body.managerPin !== undefined)) {
        throw new AppError(403, 'FORBIDDEN', 'Only owners can manage Manager roles or PINs');
      }

      let nextPinHash = target.managerPinHash;
      if (body.managerPin === null) {
        nextPinHash = null;
      } else if (typeof body.managerPin === 'string') {
        nextPinHash = await argon2.hash(body.managerPin, { type: argon2.argon2id });
      }

      const updated = await prisma.userProfile.update({
        where: { id: target.id },
        data: {
          ...(body.name !== undefined ? { name: sanitizeText(body.name, 100) } : {}),
          ...(body.role !== undefined ? { role: body.role as UserRole } : {}),
          managerPinHash: nextPinHash,
        },
      });

      invalidateUserProfileCache(updated.authUserId, updated.id);
      void recordSecurityAudit({
        storeId,
        actorProfileId: actor.id,
        action: 'STAFF_UPDATED',
        resourceType: 'UserProfile',
        resourceId: updated.id,
        req,
        metadata: { role: updated.role },
      });
      res.status(200).json({ staff: toUserProfileDTO(updated) });
    } catch (err) {
      next(err);
    }
  },
);
