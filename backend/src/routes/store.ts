import { Router } from 'express';
import { TaxMode, TerminalType, UserRole } from '@prisma/client';
import { storeOnboardingSchema, storeUpdateSchema, terminalRegisterSchema } from '@billix/shared';
import {
  getCachedStoreBundle,
  invalidateStoreCache,
  setCachedStoreBundle,
  setCachedUserProfile,
} from '../lib/cache';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole, requireStore } from '../middleware/auth';
import { validateRequest } from '../middleware/validate';
import { sanitizeOptionalText, sanitizeText } from '../utils/sanitize';
import { formatStoreSettings } from './settings';

export const storeRouter = Router();

storeRouter.use(requireAuth);

storeRouter.post(
  '/onboarding',
  validateRequest({ body: storeOnboardingSchema }),
  async (req, res, next) => {
    try {
      const profile = req.auth!.userProfile;
      const body = req.body as {
        name: string;
        address: string;
        phone: string;
        gstin?: string | null;
        upiVpa: string;
        logoUrl?: string | null;
        currency: 'INR';
        taxMode: 'INCLUSIVE' | 'EXCLUSIVE';
        defaultTerminalPrefix: string;
      };

      const cleanName = sanitizeText(body.name, 120);
      const cleanAddress = sanitizeText(body.address, 300);
      const cleanPhone = sanitizeText(body.phone, 20);
      const cleanGstin = sanitizeOptionalText(body.gstin ?? null, 15);
      const cleanUpiVpa = sanitizeText(body.upiVpa, 120);
      const cleanLogoUrl = sanitizeOptionalText(body.logoUrl ?? null, 500);

      const result = await prisma.$transaction(async (tx) => {
        const store = profile.storeId
          ? await tx.store.update({
              where: { id: profile.storeId },
              data: {
                name: cleanName,
                address: cleanAddress,
                phone: cleanPhone,
                gstin: cleanGstin,
                upiVpa: cleanUpiVpa,
                logoUrl: cleanLogoUrl,
                currency: body.currency,
                taxMode: body.taxMode as TaxMode,
                defaultTerminalPrefix: body.defaultTerminalPrefix,
                onboardingCompleted: true,
              },
            })
          : await tx.store.create({
              data: {
                ownerId: profile.id,
                name: cleanName,
                address: cleanAddress,
                phone: cleanPhone,
                gstin: cleanGstin,
                upiVpa: cleanUpiVpa,
                logoUrl: cleanLogoUrl,
                currency: body.currency,
                taxMode: body.taxMode as TaxMode,
                defaultTerminalPrefix: body.defaultTerminalPrefix,
                onboardingCompleted: true,
              },
            });

        const [, terminal, settings] = await Promise.all([
          !profile.storeId
            ? tx.userProfile.update({
                where: { id: profile.id },
                data: { storeId: store.id },
              })
            : Promise.resolve(null),
          tx.terminal.upsert({
            where: { storeId_code: { storeId: store.id, code: 'W1' } },
            update: {},
            create: {
              storeId: store.id,
              code: 'W1',
              type: TerminalType.WEB,
            },
          }),
          tx.storeSettings.upsert({
            where: { storeId: store.id },
            update: {},
            create: {
              storeId: store.id,
              billHeaderText: cleanName.toUpperCase(),
              billFooterText: 'Thank you for shopping with us!',
            },
          }),
        ]);

        return { store, terminal, settings };
      });

      setCachedUserProfile({ ...profile, storeId: result.store.id });
      setCachedStoreBundle({
        ...result.store,
        settings: result.settings,
        terminals: [result.terminal],
      });

      res.status(200).json({
        store: result.store,
        terminal: result.terminal,
        settings: formatStoreSettings(result.settings),
      });
    } catch (err) {
      next(err);
    }
  },
);

storeRouter.get('/', requireStore, async (req, res, next) => {
  try {
    const storeId = req.auth!.userProfile.storeId!;
    let store = getCachedStoreBundle(storeId);
    if (!store) {
      store = await prisma.store.findUniqueOrThrow({
        where: { id: storeId },
        include: {
          settings: true,
          terminals: { orderBy: { createdAt: 'asc' } },
        },
      });
      setCachedStoreBundle(store);
    }
    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
    res.status(200).json({
      store,
      terminals: store.terminals,
      settings: store.settings ? formatStoreSettings(store.settings) : null,
    });
  } catch (err) {
    next(err);
  }
});

storeRouter.patch(
  '/',
  requireStore,
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ body: storeUpdateSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const body = req.body as Partial<{
        name: string;
        address: string;
        phone: string;
        gstin: string | null;
        upiVpa: string;
        logoUrl: string | null;
        taxMode: 'INCLUSIVE' | 'EXCLUSIVE';
        defaultTerminalPrefix: string;
      }>;

      const updated = await prisma.store.update({
        where: { id: storeId },
        data: {
          ...(body.name !== undefined ? { name: sanitizeText(body.name, 120) } : {}),
          ...(body.address !== undefined ? { address: sanitizeText(body.address, 300) } : {}),
          ...(body.phone !== undefined ? { phone: sanitizeText(body.phone, 20) } : {}),
          ...(body.gstin !== undefined ? { gstin: sanitizeOptionalText(body.gstin, 15) } : {}),
          ...(body.upiVpa !== undefined ? { upiVpa: sanitizeText(body.upiVpa, 120) } : {}),
          ...(body.logoUrl !== undefined ? { logoUrl: sanitizeOptionalText(body.logoUrl, 500) } : {}),
          ...(body.taxMode !== undefined ? { taxMode: body.taxMode as TaxMode } : {}),
          ...(body.defaultTerminalPrefix !== undefined
            ? { defaultTerminalPrefix: body.defaultTerminalPrefix }
            : {}),
        },
      });

      invalidateStoreCache(storeId);
      res.status(200).json({ store: updated });
    } catch (err) {
      next(err);
    }
  },
);

storeRouter.post(
  '/terminals',
  requireStore,
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ body: terminalRegisterSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { code, type } = req.body as { code: string; type: TerminalType };
      const terminal = await prisma.terminal.upsert({
        where: { storeId_code: { storeId, code } },
        update: { type },
        create: { storeId, code, type },
      });
      invalidateStoreCache(storeId);
      res.status(200).json({ terminal });
    } catch (err) {
      next(err);
    }
  },
);
