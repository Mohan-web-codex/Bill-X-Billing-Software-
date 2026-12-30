import type { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { logger } from '../config/logger';
import { sanitizeOptionalText, sanitizeText } from '../utils/sanitize';
import { prisma } from './prisma';

export type SecurityAuditAction =
  | 'AUTH_SIGNUP'
  | 'AUTH_LOGIN'
  | 'AUTH_PASSWORD_RESET'
  | 'AUTH_RECOVERY_CODE'
  | 'MANAGER_PIN_SET'
  | 'MANAGER_PIN_VERIFIED'
  | 'MANAGER_PIN_FAILED'
  | 'MANAGER_PIN_LOCKED'
  | 'INVOICE_VOIDED'
  | 'INVOICE_RETURNED'
  | 'STOCK_ADJUSTED'
  | 'STAFF_CREATED'
  | 'STAFF_UPDATED'
  | 'SETTINGS_UPDATED'
  | 'BACKUP_EXPORTED'
  | 'BACKUP_IMPORTED'
  | 'PRINTER_CHANGED'
  | 'TEMPLATE_CHANGED';

export interface RecordSecurityAuditInput {
  storeId?: string | null;
  actorProfileId?: string | null;
  action: SecurityAuditAction | string;
  resourceType: string;
  resourceId?: string | null;
  req?: Request;
  metadata?: Record<string, unknown> | null;
}

function extractRequestMeta(req?: Request): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  if (!req) return { ipAddress: null, userAgent: null };
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
      ? forwarded.split(',')[0]
      : req.ip;
  const rawUa = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null;
  return {
    ipAddress: sanitizeOptionalText(rawIp, 64),
    userAgent: sanitizeOptionalText(rawUa, 200),
  };
}

/**
 * Persists an immutable security audit event to Neon PostgreSQL (`SecurityAuditLog`).
 * Non-fatal if mocked in unit tests without the delegate or if an auxiliary DB failure occurs.
 */
export async function recordSecurityAudit(input: RecordSecurityAuditInput): Promise<void> {
  try {
    const delegate = (prisma as unknown as {
      securityAuditLog?: {
        create?: (args: { data: Prisma.SecurityAuditLogUncheckedCreateInput }) => Promise<unknown>;
      };
    }).securityAuditLog;

    if (!delegate || typeof delegate.create !== 'function') {
      return;
    }

    const { ipAddress, userAgent } = extractRequestMeta(input.req);
    await delegate.create({
      data: {
        storeId: input.storeId ?? null,
        actorProfileId: input.actorProfileId ?? null,
        action: sanitizeText(input.action, 80),
        resourceType: sanitizeText(input.resourceType, 60),
        resourceId: sanitizeOptionalText(input.resourceId ?? null, 100),
        ipAddress,
        userAgent,
        metadata: input.metadata
          ? (JSON.parse(JSON.stringify(input.metadata)) as Prisma.InputJsonValue)
          : undefined,
      },
    });
  } catch (err) {
    logger.warn({ err, action: input.action }, 'SecurityAuditLog write failed');
  }
}
