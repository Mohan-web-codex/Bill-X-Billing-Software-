import { Router } from 'express';
import {
  BillPaperWidth,
  ReceiptLanguage,
  UserRole,
  type ReceiptTemplate,
} from '@prisma/client';
import {
  idParamSchema,
  receiptTemplateCreateSchema,
  receiptTemplateUpdateSchema,
  type ReceiptTemplateDTO,
} from '@billix/shared';
import { z } from 'zod';
import { recordSecurityAudit } from '../lib/audit';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole, requireStore } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateRequest } from '../middleware/validate';
import { sanitizeText } from '../utils/sanitize';

export const receiptTemplatesRouter = Router();

export function formatReceiptTemplate(tpl: ReceiptTemplate): ReceiptTemplateDTO {
  return {
    id: tpl.id,
    storeId: tpl.storeId,
    name: tpl.name,
    language: tpl.language === ReceiptLanguage.ta ? 'ta' : 'en',
    paperWidth: tpl.paperWidth === BillPaperWidth.W58MM ? '58mm' : '80mm',
    headerTitle: tpl.headerTitle,
    subHeader: tpl.subHeader,
    showLogo: tpl.showLogo,
    showGstin: tpl.showGstin,
    showHsn: tpl.showHsn,
    showTaxBreakup: tpl.showTaxBreakup,
    showUpiQr: tpl.showUpiQr,
    footerText: tpl.footerText,
    isDefault: tpl.isDefault,
    createdAt: tpl.createdAt.toISOString(),
    updatedAt: tpl.updatedAt.toISOString(),
  };
}

receiptTemplatesRouter.use(requireAuth, requireStore);

receiptTemplatesRouter.get('/', async (req, res, next) => {
  try {
    const storeId = req.auth!.userProfile.storeId!;
    const dbStart = performance.now();
    const templates = await prisma.receiptTemplate.findMany({
      where: { storeId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    res.locals.dbDurMs = Number((performance.now() - dbStart).toFixed(2));
    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
    res.vary('Authorization');
    res.status(200).json({ templates: templates.map(formatReceiptTemplate) });
  } catch (err) {
    next(err);
  }
});

receiptTemplatesRouter.post(
  '/',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ body: receiptTemplateCreateSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const body = req.body as z.infer<typeof receiptTemplateCreateSchema>;

      const created = await prisma.$transaction(async (tx) => {
        const count = await tx.receiptTemplate.count({ where: { storeId } });
        const shouldBeDefault = body.isDefault || count === 0;
        if (shouldBeDefault) {
          await tx.receiptTemplate.updateMany({
            where: { storeId, isDefault: true },
            data: { isDefault: false },
          });
        }
        return tx.receiptTemplate.create({
          data: {
            storeId,
            name: sanitizeText(body.name, 80),
            language: body.language as ReceiptLanguage,
            paperWidth: body.paperWidth === '58mm' ? BillPaperWidth.W58MM : BillPaperWidth.W80MM,
            headerTitle: sanitizeText(body.headerTitle, 200),
            subHeader: sanitizeText(body.subHeader, 200),
            showLogo: body.showLogo,
            showGstin: body.showGstin,
            showHsn: body.showHsn,
            showTaxBreakup: body.showTaxBreakup,
            showUpiQr: body.showUpiQr,
            footerText: sanitizeText(body.footerText, 250),
            isDefault: shouldBeDefault,
          },
        });
      });

      void recordSecurityAudit({
        storeId,
        actorProfileId: actor.id,
        action: 'TEMPLATE_CHANGED',
        resourceType: 'ReceiptTemplate',
        resourceId: created.id,
        req,
        metadata: { event: 'created', name: created.name, language: created.language },
      });

      res.status(201).json({ template: formatReceiptTemplate(created) });
    } catch (err) {
      next(err);
    }
  },
);

receiptTemplatesRouter.patch(
  '/:id',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ params: idParamSchema, body: receiptTemplateUpdateSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const { id } = req.params as { id: string };
      const body = req.body as z.infer<typeof receiptTemplateUpdateSchema>;

      const existing = await prisma.receiptTemplate.findFirst({ where: { id, storeId } });
      if (!existing) {
        throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Receipt template not found');
      }

      const updated = await prisma.$transaction(async (tx) => {
        if (body.isDefault) {
          await tx.receiptTemplate.updateMany({
            where: { storeId, id: { not: existing.id } },
            data: { isDefault: false },
          });
        }
        return tx.receiptTemplate.update({
          where: { id: existing.id },
          data: {
            ...(body.name !== undefined ? { name: sanitizeText(body.name, 80) } : {}),
            ...(body.language !== undefined ? { language: body.language as ReceiptLanguage } : {}),
            ...(body.paperWidth !== undefined
              ? {
                  paperWidth:
                    body.paperWidth === '58mm' ? BillPaperWidth.W58MM : BillPaperWidth.W80MM,
                }
              : {}),
            ...(body.headerTitle !== undefined
              ? { headerTitle: sanitizeText(body.headerTitle, 200) }
              : {}),
            ...(body.subHeader !== undefined
              ? { subHeader: sanitizeText(body.subHeader, 200) }
              : {}),
            ...(body.showLogo !== undefined ? { showLogo: body.showLogo } : {}),
            ...(body.showGstin !== undefined ? { showGstin: body.showGstin } : {}),
            ...(body.showHsn !== undefined ? { showHsn: body.showHsn } : {}),
            ...(body.showTaxBreakup !== undefined ? { showTaxBreakup: body.showTaxBreakup } : {}),
            ...(body.showUpiQr !== undefined ? { showUpiQr: body.showUpiQr } : {}),
            ...(body.footerText !== undefined
              ? { footerText: sanitizeText(body.footerText, 250) }
              : {}),
            ...(body.isDefault !== undefined ? { isDefault: body.isDefault } : {}),
          },
        });
      });

      void recordSecurityAudit({
        storeId,
        actorProfileId: actor.id,
        action: 'TEMPLATE_CHANGED',
        resourceType: 'ReceiptTemplate',
        resourceId: updated.id,
        req,
        metadata: { event: 'updated', name: updated.name },
      });

      res.status(200).json({ template: formatReceiptTemplate(updated) });
    } catch (err) {
      next(err);
    }
  },
);

receiptTemplatesRouter.delete(
  '/:id',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const { id } = req.params as { id: string };

      const existing = await prisma.receiptTemplate.findFirst({ where: { id, storeId } });
      if (!existing) {
        throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Receipt template not found');
      }

      await prisma.$transaction(async (tx) => {
        await tx.receiptTemplate.delete({ where: { id: existing.id } });
        if (existing.isDefault) {
          const replacement = await tx.receiptTemplate.findFirst({
            where: { storeId },
            orderBy: { createdAt: 'asc' },
          });
          if (replacement) {
            await tx.receiptTemplate.update({
              where: { id: replacement.id },
              data: { isDefault: true },
            });
          }
        }
      });

      void recordSecurityAudit({
        storeId,
        actorProfileId: actor.id,
        action: 'TEMPLATE_CHANGED',
        resourceType: 'ReceiptTemplate',
        resourceId: existing.id,
        req,
        metadata: { event: 'deleted', name: existing.name },
      });

      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

receiptTemplatesRouter.post(
  '/:id/set-default',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };

      const existing = await prisma.receiptTemplate.findFirst({ where: { id, storeId } });
      if (!existing) {
        throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Receipt template not found');
      }

      const updated = await prisma.$transaction(async (tx) => {
        await tx.receiptTemplate.updateMany({
          where: { storeId, id: { not: existing.id } },
          data: { isDefault: false },
        });
        return tx.receiptTemplate.update({
          where: { id: existing.id },
          data: { isDefault: true },
        });
      });

      res.status(200).json({ template: formatReceiptTemplate(updated) });
    } catch (err) {
      next(err);
    }
  },
);
