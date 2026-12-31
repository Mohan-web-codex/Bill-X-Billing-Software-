import net from 'node:net';
import { Router } from 'express';
import {
  BillPaperWidth,
  PrinterConnectionType,
  ReceiptLanguage,
  UserRole,
  type PrinterDevice,
  type ReceiptTemplate,
} from '@prisma/client';
import {
  BILL_LABELS,
  buildEscPosReceiptBytes,
  escPosBytesToBase64,
  formatBilingualReceipt,
  idParamSchema,
  printerDeviceCreateSchema,
  printerDeviceUpdateSchema,
  printerDispatchSchema,
  type BillPaperWidth as SharedPaperWidth,
  type PrinterDeviceDTO,
  type SupportedLanguage,
} from '@billix/shared';
import { z } from 'zod';
import { recordSecurityAudit } from '../lib/audit';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole, requireStore } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateRequest } from '../middleware/validate';
import { sanitizeOptionalText, sanitizeText } from '../utils/sanitize';
import { formatReceiptTemplate } from './templates';

export const printersRouter = Router();

export function formatPrinterDevice(device: PrinterDevice): PrinterDeviceDTO {
  return {
    id: device.id,
    storeId: device.storeId,
    name: device.name,
    connectionType: device.connectionType,
    paperWidth: device.paperWidth === BillPaperWidth.W58MM ? '58mm' : '80mm',
    address: device.address,
    port: device.port,
    autoCut: device.autoCut,
    openCashDrawer: device.openCashDrawer,
    isDefault: device.isDefault,
    isActive: device.isActive,
    lastTestedAt: device.lastTestedAt ? device.lastTestedAt.toISOString() : null,
    lastStatus: device.lastStatus,
    createdAt: device.createdAt.toISOString(),
    updatedAt: device.updatedAt.toISOString(),
  };
}

function isBlockedPrinterTargetHost(address: string): boolean {
  const lower = address.trim().toLowerCase();
  return (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.startsWith('169.254.169.254')
  );
}

function sendTcpRaw9100(
  host: string,
  port: number,
  bytes: Uint8Array,
  timeoutMs = 2500,
): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  return new Promise((resolve) => {
    const started = performance.now();
    const socket = net.connect({ host, port });
    let settled = false;

    const finish = (ok: boolean, error?: string) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({
        ok,
        latencyMs: Math.round(performance.now() - started),
        ...(error ? { error } : {}),
      });
    };

    socket.setTimeout(timeoutMs);
    socket.on('connect', () => {
      socket.write(Buffer.from(bytes), (writeErr) => {
        if (writeErr) {
          finish(false, writeErr.message);
        } else {
          socket.end(() => finish(true));
        }
      });
    });
    socket.on('timeout', () => finish(false, 'Printer TCP connection timed out'));
    socket.on('error', (err) => finish(false, err.message));
  });
}

printersRouter.use(requireAuth, requireStore);

printersRouter.get('/', async (req, res, next) => {
  try {
    const storeId = req.auth!.userProfile.storeId!;
    const dbStart = performance.now();
    const printers = await prisma.printerDevice.findMany({
      where: { storeId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    res.locals.dbDurMs = Number((performance.now() - dbStart).toFixed(2));
    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
    res.vary('Authorization');
    res.status(200).json({ printers: printers.map(formatPrinterDevice) });
  } catch (err) {
    next(err);
  }
});

printersRouter.post(
  '/',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ body: printerDeviceCreateSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const body = req.body as z.infer<typeof printerDeviceCreateSchema>;

      if (body.address && isBlockedPrinterTargetHost(body.address)) {
        throw new AppError(400, 'INVALID_PRINTER_ADDRESS', 'Reserved loopback/metadata hostnames are not permitted');
      }

      const created = await prisma.$transaction(async (tx) => {
        const existingCount = await tx.printerDevice.count({ where: { storeId } });
        const shouldBeDefault = body.isDefault || existingCount === 0;
        if (shouldBeDefault) {
          await tx.printerDevice.updateMany({
            where: { storeId, isDefault: true },
            data: { isDefault: false },
          });
        }
        return tx.printerDevice.create({
          data: {
            storeId,
            name: sanitizeText(body.name, 80),
            connectionType: body.connectionType as PrinterConnectionType,
            paperWidth: body.paperWidth === '58mm' ? BillPaperWidth.W58MM : BillPaperWidth.W80MM,
            address: sanitizeOptionalText(body.address ?? null, 160),
            port: body.port,
            autoCut: body.autoCut,
            openCashDrawer: body.openCashDrawer,
            isDefault: shouldBeDefault,
            isActive: body.isActive,
          },
        });
      });

      void recordSecurityAudit({
        storeId,
        actorProfileId: actor.id,
        action: 'PRINTER_CHANGED',
        resourceType: 'PrinterDevice',
        resourceId: created.id,
        req,
        metadata: { event: 'created', connectionType: created.connectionType, name: created.name },
      });

      res.status(201).json({ printer: formatPrinterDevice(created) });
    } catch (err) {
      next(err);
    }
  },
);

printersRouter.patch(
  '/:id',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ params: idParamSchema, body: printerDeviceUpdateSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const { id } = req.params as { id: string };
      const body = req.body as z.infer<typeof printerDeviceUpdateSchema>;

      const existing = await prisma.printerDevice.findFirst({ where: { id, storeId } });
      if (!existing) {
        throw new AppError(404, 'PRINTER_NOT_FOUND', 'Printer device not found');
      }

      if (body.address && isBlockedPrinterTargetHost(body.address)) {
        throw new AppError(400, 'INVALID_PRINTER_ADDRESS', 'Reserved loopback/metadata hostnames are not permitted');
      }

      const updated = await prisma.$transaction(async (tx) => {
        if (body.isDefault) {
          await tx.printerDevice.updateMany({
            where: { storeId, id: { not: existing.id } },
            data: { isDefault: false },
          });
        }
        return tx.printerDevice.update({
          where: { id: existing.id },
          data: {
            ...(body.name !== undefined ? { name: sanitizeText(body.name, 80) } : {}),
            ...(body.connectionType !== undefined
              ? { connectionType: body.connectionType as PrinterConnectionType }
              : {}),
            ...(body.paperWidth !== undefined
              ? {
                  paperWidth:
                    body.paperWidth === '58mm' ? BillPaperWidth.W58MM : BillPaperWidth.W80MM,
                }
              : {}),
            ...(body.address !== undefined
              ? { address: sanitizeOptionalText(body.address, 160) }
              : {}),
            ...(body.port !== undefined ? { port: body.port } : {}),
            ...(body.autoCut !== undefined ? { autoCut: body.autoCut } : {}),
            ...(body.openCashDrawer !== undefined ? { openCashDrawer: body.openCashDrawer } : {}),
            ...(body.isDefault !== undefined ? { isDefault: body.isDefault } : {}),
            ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
          },
        });
      });

      void recordSecurityAudit({
        storeId,
        actorProfileId: actor.id,
        action: 'PRINTER_CHANGED',
        resourceType: 'PrinterDevice',
        resourceId: updated.id,
        req,
        metadata: { event: 'updated', name: updated.name },
      });

      res.status(200).json({ printer: formatPrinterDevice(updated) });
    } catch (err) {
      next(err);
    }
  },
);

printersRouter.delete(
  '/:id',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const actor = req.auth!.userProfile;
      const storeId = actor.storeId!;
      const { id } = req.params as { id: string };

      const existing = await prisma.printerDevice.findFirst({ where: { id, storeId } });
      if (!existing) {
        throw new AppError(404, 'PRINTER_NOT_FOUND', 'Printer device not found');
      }

      await prisma.$transaction(async (tx) => {
        await tx.printerDevice.delete({ where: { id: existing.id } });
        if (existing.isDefault) {
          const replacement = await tx.printerDevice.findFirst({
            where: { storeId },
            orderBy: { createdAt: 'asc' },
          });
          if (replacement) {
            await tx.printerDevice.update({
              where: { id: replacement.id },
              data: { isDefault: true },
            });
          }
        }
      });

      void recordSecurityAudit({
        storeId,
        actorProfileId: actor.id,
        action: 'PRINTER_CHANGED',
        resourceType: 'PrinterDevice',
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

printersRouter.post(
  '/:id/set-default',
  requireRole(UserRole.OWNER, UserRole.MANAGER),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };

      const existing = await prisma.printerDevice.findFirst({ where: { id, storeId } });
      if (!existing) {
        throw new AppError(404, 'PRINTER_NOT_FOUND', 'Printer device not found');
      }

      const updated = await prisma.$transaction(async (tx) => {
        await tx.printerDevice.updateMany({
          where: { storeId, id: { not: existing.id } },
          data: { isDefault: false },
        });
        return tx.printerDevice.update({
          where: { id: existing.id },
          data: { isDefault: true, isActive: true },
        });
      });

      res.status(200).json({ printer: formatPrinterDevice(updated) });
    } catch (err) {
      next(err);
    }
  },
);

async function handlePrinterDispatch(
  storeId: string,
  printer: PrinterDevice,
  body: z.infer<typeof printerDispatchSchema>,
  isTest: boolean,
) {
  const [store, explicitTemplate, defaultTemplate, settings] = await Promise.all([
    prisma.store.findUniqueOrThrow({ where: { id: storeId } }),
    body.templateId
      ? prisma.receiptTemplate.findFirst({ where: { id: body.templateId, storeId } })
      : Promise.resolve(null),
    prisma.receiptTemplate.findFirst({
      where: { storeId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    }),
    prisma.storeSettings.findUnique({ where: { storeId } }),
  ]);

  const activeTemplate: ReceiptTemplate | null = explicitTemplate ?? defaultTemplate;
  const resolvedLang: SupportedLanguage =
    body.language ??
    (activeTemplate?.language === ReceiptLanguage.ta
      ? 'ta'
      : settings?.billLanguage === 'ta'
        ? 'ta'
        : 'en');
  const resolvedPaperWidth: SharedPaperWidth =
    printer.paperWidth === BillPaperWidth.W58MM ? '58mm' : '80mm';

  const testInvoice = {
    invoiceNumber: 'TEST-0001',
    createdAt: new Date().toISOString(),
    paymentMode: 'CASH' as const,
    subtotalPaise: 10000,
    taxPaise: 500,
    discountPaise: 0,
    totalPaise: 10500,
    customerName: BILL_LABELS[resolvedLang].testPrintTitle,
    items: [
      {
        itemNameSnapshot: isTest ? 'Billix Thermal Test Item' : 'Receipt Line Item',
        skuSnapshot: 'TEST-SKU',
        hsnCode: '1006',
        quantity: 1,
        unitPricePaiseSnapshot: 10000,
        taxRateBpsSnapshot: 500,
        lineTotalPaise: 10500,
      },
    ],
  };

  const formatted = formatBilingualReceipt({
    store: {
      name: store.name,
      address: store.address,
      phone: store.phone,
      gstin: store.gstin,
      upiVpa: store.upiVpa,
    },
    template: {
      language: resolvedLang,
      paperWidth: resolvedPaperWidth,
      headerTitle: activeTemplate?.headerTitle ?? settings?.billHeaderText ?? '',
      subHeader: activeTemplate?.subHeader ?? '',
      showGstin: activeTemplate?.showGstin ?? settings?.showGstin ?? true,
      showHsn: activeTemplate?.showHsn ?? false,
      showTaxBreakup: activeTemplate?.showTaxBreakup ?? true,
      showUpiQr: activeTemplate?.showUpiQr ?? true,
      footerText: activeTemplate?.footerText ?? settings?.billFooterText ?? '',
    },
    invoice: body.invoice ?? testInvoice,
  });

  const escPosBytes = buildEscPosReceiptBytes(formatted, {
    autoCut: printer.autoCut,
    openCashDrawer: isTest ? false : printer.openCashDrawer,
  });
  const escPosBase64 = body.escPosBase64 ?? escPosBytesToBase64(escPosBytes);

  if (
    printer.connectionType === PrinterConnectionType.WIRED_LAN ||
    printer.connectionType === PrinterConnectionType.WIFI
  ) {
    if (!printer.address || isBlockedPrinterTargetHost(printer.address)) {
      throw new AppError(400, 'INVALID_PRINTER_ADDRESS', 'Network printer requires a valid LAN IP address');
    }

    const tcpResult = await sendTcpRaw9100(
      printer.address,
      printer.port,
      Buffer.from(escPosBase64, 'base64'),
    );
    const nextStatus = tcpResult.ok ? 'connected' : 'unreachable_fallback';
    const updatedPrinter = await prisma.printerDevice.update({
      where: { id: printer.id },
      data: {
        lastTestedAt: new Date(),
        lastStatus: nextStatus,
      },
    });

    return {
      dispatched: tcpResult.ok,
      mode: tcpResult.ok ? ('tcp_raw' as const) : ('system_fallback' as const),
      fallbackRequired: !tcpResult.ok,
      latencyMs: tcpResult.latencyMs,
      reason: tcpResult.error ?? null,
      printer: formatPrinterDevice(updatedPrinter),
      template: activeTemplate ? formatReceiptTemplate(activeTemplate) : null,
      receipt: formatted,
      escPosBase64,
    };
  }

  const updatedPrinter = await prisma.printerDevice.update({
    where: { id: printer.id },
    data: {
      lastTestedAt: new Date(),
      lastStatus:
        printer.connectionType === PrinterConnectionType.SYSTEM_PRINT
          ? 'system_print_ready'
          : 'client_transport_ready',
    },
  });

  return {
    dispatched: true,
    mode:
      printer.connectionType === PrinterConnectionType.SYSTEM_PRINT
        ? ('system_print' as const)
        : ('client_transport' as const),
    fallbackRequired: false,
    latencyMs: 0,
    reason: null,
    printer: formatPrinterDevice(updatedPrinter),
    template: activeTemplate ? formatReceiptTemplate(activeTemplate) : null,
    receipt: formatted,
    escPosBase64,
  };
}

printersRouter.post(
  '/:id/test',
  validateRequest({ params: idParamSchema, body: printerDispatchSchema.optional() }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };
      const printer = await prisma.printerDevice.findFirst({ where: { id, storeId } });
      if (!printer) {
        throw new AppError(404, 'PRINTER_NOT_FOUND', 'Printer device not found');
      }
      const outcome = await handlePrinterDispatch(storeId, printer, req.body ?? {}, true);
      res.status(200).json(outcome);
    } catch (err) {
      next(err);
    }
  },
);

printersRouter.post(
  '/:id/print',
  validateRequest({ params: idParamSchema, body: printerDispatchSchema }),
  async (req, res, next) => {
    try {
      const storeId = req.auth!.userProfile.storeId!;
      const { id } = req.params as { id: string };
      const printer = await prisma.printerDevice.findFirst({ where: { id, storeId } });
      if (!printer) {
        throw new AppError(404, 'PRINTER_NOT_FOUND', 'Printer device not found');
      }
      const outcome = await handlePrinterDispatch(storeId, printer, req.body, false);
      res.status(200).json(outcome);
    } catch (err) {
      next(err);
    }
  },
);
