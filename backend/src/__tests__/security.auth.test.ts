import argon2 from 'argon2';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserRole } from '@prisma/client';

const STORE_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_STORE_ID = '99999999-9999-4999-8999-999999999999';
const OWNER_ID = '22222222-2222-4222-8222-222222222222';
const CASHIER_ID = '33333333-3333-4333-8333-333333333333';

let ownerPinHash = '';
const profilesByAuthId = new Map<string, Record<string, unknown>>();
const profilesByEmail = new Map<string, Record<string, unknown>>();
const securityAuditRows: Array<Record<string, unknown>> = [];

vi.mock('../lib/prisma', () => {
  const prismaMock = {
    $queryRaw: vi.fn(async () => [{ '?column?': 1 }]),
    userProfile: {
      findUnique: vi.fn(async ({ where }: { where: { authUserId?: string; email?: string } }) => {
        if (where.authUserId) return profilesByAuthId.get(where.authUserId) ?? null;
        if (where.email) return profilesByEmail.get(where.email) ?? null;
        return null;
      }),
      findMany: vi.fn(async ({ where }: { where: { storeId?: string; role?: unknown } }) => {
        return Array.from(profilesByAuthId.values()).filter(
          (p) => p.storeId === where.storeId && (p.role === 'OWNER' || p.role === 'MANAGER'),
        );
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const record: Record<string, unknown> = {
          id: '44444444-4444-4444-8444-444444444444',
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        profilesByAuthId.set(String(record.authUserId), record);
        profilesByEmail.set(String(record.email), record);
        return record;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        for (const p of profilesByAuthId.values()) {
          if (p.id === where.id) {
            Object.assign(p, data, { updatedAt: new Date() });
            return p;
          }
        }
        return null;
      }),
    },
    store: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === STORE_ID
          ? {
              id: STORE_ID,
              name: 'Test Store',
              address: '100 MG Road, Chennai',
              phone: '+919876543210',
              upiVpa: 'test@upi',
              taxMode: 'INCLUSIVE',
              settings: null,
              terminals: [],
            }
          : null,
      ),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => ({
        id: where.id,
        name: 'Test Store',
        address: '100 MG Road, Chennai',
        phone: '+919876543210',
        upiVpa: 'test@upi',
        taxMode: 'INCLUSIVE',
        settings: null,
        terminals: [],
      })),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => ({
        id: where.id,
        ownerId: OWNER_ID,
        ...data,
        onboardingCompleted: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: STORE_ID,
        ...data,
        onboardingCompleted: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    },
    terminal: {
      upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => ({
        id: '66666666-6666-4666-8666-666666666666',
        ...create,
        createdAt: new Date(),
      })),
    },
    storeSettings: {
      upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => ({
        billPaperWidth: 'W80MM',
        billHeaderText: '',
        billFooterText: 'Thank you for shopping with us!',
        showLogo: true,
        showGstin: true,
        showSku: false,
        appLanguage: 'en',
        billLanguage: 'en',
        syncEnabled: true,
        updatedAt: new Date(),
        ...create,
      })),
    },
    category: {
      findMany: vi.fn(async () => []),
      findUnique: vi.fn(async () => null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: '55555555-5555-4555-8555-555555555555',
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    },
    securityAuditLog: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: '77777777-7777-4777-8777-777777777777', createdAt: new Date(), ...data };
        securityAuditRows.push(row);
        return row;
      }),
      findMany: vi.fn(async ({ where }: { where: { storeId: string } }) =>
        securityAuditRows
          .filter((r) => r.storeId === where.storeId)
          .map((r) => ({ ...r, actor: { name: 'Owner', email: 'owner@test.local', role: UserRole.OWNER } })),
      ),
    },
  };
  (prismaMock as Record<string, unknown>).$transaction = vi.fn(
    async (fn: (tx: typeof prismaMock) => Promise<unknown>) => fn(prismaMock),
  );
  return { prisma: prismaMock };
});

import { createApp } from '../app';
import { resetAllPinLockouts } from '../lib/cache';
import { setTestTokenVerifier } from '../middleware/auth';
import { assertStoreOwnedKey, validateAndBuildObjectKey } from '../lib/storage';
import { sanitizeCsvCell, sanitizeText } from '../utils/sanitize';

describe('Security, Auth, Zod Injection Defense & RBAC', () => {
  const app = createApp();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    ownerPinHash = await argon2.hash('2580', { type: argon2.argon2id });
    setTestTokenVerifier(async (token: string) => {
      if (token === 'owner-token') {
        return { sub: 'auth-owner-1', email: 'owner@test.local', name: 'Owner' };
      }
      if (token === 'cashier-token') {
        return { sub: 'auth-cashier-1', email: 'cashier@test.local', name: 'Cashier' };
      }
      throw new Error('Invalid token');
    });
  });

  beforeEach(() => {
    resetAllPinLockouts();
    profilesByAuthId.clear();
    profilesByEmail.clear();

    const owner = {
      id: OWNER_ID,
      authUserId: 'auth-owner-1',
      email: 'owner@test.local',
      name: 'Owner',
      role: UserRole.OWNER,
      storeId: STORE_ID,
      managerPinHash: ownerPinHash,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const cashier = {
      id: CASHIER_ID,
      authUserId: 'auth-cashier-1',
      email: 'cashier@test.local',
      name: 'Cashier',
      role: UserRole.CASHIER,
      storeId: STORE_ID,
      managerPinHash: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    profilesByAuthId.set(owner.authUserId, owner);
    profilesByEmail.set(owner.email, owner);
    profilesByAuthId.set(cashier.authUserId, cashier);
    profilesByEmail.set(cashier.email, cashier);
  });

  it('rejects missing or invalid Bearer tokens with 401 and sets Helmet security headers', async () => {
    const resMissing = await request(app).get('/api/auth/me');
    expect(resMissing.status).toBe(401);
    expect(resMissing.headers['x-content-type-options']).toBe('nosniff');
    expect(resMissing.headers['x-powered-by']).toBeUndefined();

    const resInvalid = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer tampered.jwt.value');
    expect(resInvalid.status).toBe(401);
  });

  it('blocks disallowed CORS origins', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil-attacker.example.com');
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('CORS_FORBIDDEN');
  });

  it('enforces RBAC: cashier cannot create staff, categories, or presigned uploads', async () => {
    const staffRes = await request(app)
      .post('/api/staff')
      .set('Authorization', 'Bearer cashier-token')
      .send({ email: 'new@test.local', name: 'New Staff', role: 'CASHIER' });
    expect(staffRes.status).toBe(403);

    const catRes = await request(app)
      .post('/api/categories')
      .set('Authorization', 'Bearer cashier-token')
      .send({ storeId: STORE_ID, name: 'Beverages' });
    expect(catRes.status).toBe(403);

    const uploadRes = await request(app)
      .post('/api/storage/presign-upload')
      .set('Authorization', 'Bearer cashier-token')
      .send({ folder: 'logos', contentType: 'image/png', sizeBytes: 1024 });
    expect(uploadRes.status).toBe(403);
  });

  it('blocks cross-store access in requireStore', async () => {
    const res = await request(app)
      .post('/api/categories')
      .set('Authorization', 'Bearer owner-token')
      .send({ storeId: OTHER_STORE_ID, name: 'Hijacked Category' });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('FORBIDDEN_STORE_ACCESS');
  });

  it('rejects malformed UUIDs, SQLi/XSS payloads, and invalid UPI VPAs via Zod', async () => {
    const badStore = await request(app)
      .post('/api/store/onboarding')
      .set('Authorization', 'Bearer owner-token')
      .send({
        name: 'Store',
        address: 'Valid Address 12345',
        phone: '+919876543210',
        upiVpa: "bad'; DROP TABLE \"Invoice\";--",
      });
    expect(badStore.status).toBe(400);
    expect(badStore.body.code).toBe('VALIDATION_ERROR');
    expect(badStore.body.error).toBe('Please fix the highlighted fields');
    expect(badStore.body.fieldErrors?.upiVpa).toContain('UPI');

    const badInvoice = await request(app)
      .post('/api/invoices')
      .set('Authorization', 'Bearer owner-token')
      .send({
        storeId: STORE_ID,
        terminalId: "1' OR '1'='1",
        idempotencyKey: 'key-12345678',
        paymentMode: 'SPLIT',
        items: [],
      });
    expect(badInvoice.status).toBe(400);
  });

  it('verifies Manager PIN with Argon2 and rejects wrong PINs', async () => {
    const validRes = await request(app)
      .post('/api/auth/verify-pin')
      .set('Authorization', 'Bearer owner-token')
      .send({ pin: '2580' });
    expect(validRes.status).toBe(200);
    expect(validRes.body.verified).toBe(true);

    const invalidRes = await request(app)
      .post('/api/auth/verify-pin')
      .set('Authorization', 'Bearer owner-token')
      .send({ pin: '9999' });
    expect(invalidRes.status).toBe(403);
    expect(invalidRes.body.error).toBe('INVALID_MANAGER_PIN');
  });

  it('sanitizes HTML/control characters and CSV spreadsheet formula injection', () => {
    expect(sanitizeText('<script>alert(1)</script>Basmati Rice\u0000')).toBe('alert(1)Basmati Rice');
    expect(sanitizeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
  });

  it('enforces server-generated S3 keys, MIME/size bounds, and prevents cross-store key traversal', () => {
    const key = validateAndBuildObjectKey(STORE_ID, 'logos', 'image/png', 1024);
    expect(key).toMatch(new RegExp(`^stores/${STORE_ID}/logos/[0-9a-f-]+\\.png$`));

    expect(() => validateAndBuildObjectKey(STORE_ID, 'logos', 'text/html', 1024)).toThrow();
    expect(() =>
      validateAndBuildObjectKey(STORE_ID, 'logos', 'image/png', 10 * 1024 * 1024),
    ).toThrow();
    expect(() => assertStoreOwnedKey(STORE_ID, `stores/${OTHER_STORE_ID}/logos/abc.png`)).toThrow();
    expect(() =>
      assertStoreOwnedKey(STORE_ID, `stores/${STORE_ID}/logos/../../secret.json`),
    ).toThrow();
  });

  it('returns structured fieldErrors for 9-digit phone and accepts blank optional GSTIN on onboarding', async () => {
    const badPhoneRes = await request(app)
      .post('/api/store/onboarding')
      .set('Authorization', 'Bearer owner-token')
      .send({
        name: 'Billix Mart',
        address: '12 Anna Salai',
        phone: '123456789',
        upiVpa: 'billix@upi',
        gstin: '',
      });
    expect(badPhoneRes.status).toBe(400);
    expect(badPhoneRes.body.error).toBe('Please fix the highlighted fields');
    expect(badPhoneRes.body.code).toBe('VALIDATION_ERROR');
    expect(badPhoneRes.body.fieldErrors?.phone).toBe('Enter a valid 10-digit mobile number starting with 6–9');

    const okRes = await request(app)
      .post('/api/store/onboarding')
      .set('Authorization', 'Bearer owner-token')
      .send({
        name: 'Billix Mart',
        address: '12 Anna Salai',
        phone: '9876543210',
        upiVpa: 'billix@upi',
        gstin: '',
      });
    expect(okRes.status).toBe(200);
    expect(okRes.body.store.phone).toBe('+919876543210');
    expect(okRes.body.store.gstin).toBeNull();
    expect(okRes.headers['x-request-id']).toBeTruthy();
    expect(okRes.headers['x-response-time']).toMatch(/ms$/);
  });

  it('exposes /api/health/ready with request-id and applies 2000-req rate-limit headers on API routes', async () => {
    const res = await request(app).get('/api/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.ready).toBe(true);
    expect(res.headers['x-request-id']).toBeTruthy();

    const apiRes = await request(app)
      .get('/api/categories')
      .set('Authorization', 'Bearer owner-token');
    expect(apiRes.status).toBe(200);
    expect(apiRes.headers['x-ratelimit-limit']).toBe('2000');
  });

  it('rejects non-JSON payloads with 415 and blocks SVG XSS uploads', async () => {
    const ctRes = await request(app)
      .post('/api/auth/verify-pin')
      .set('Authorization', 'Bearer owner-token')
      .set('Content-Type', 'text/plain')
      .send('pin=2580');
    expect(ctRes.status).toBe(415);

    const svgRes = await request(app)
      .post('/api/storage/presign-upload')
      .set('Authorization', 'Bearer owner-token')
      .send({
        folder: 'logos',
        contentType: 'image/svg+xml',
        filename: 'evil.svg',
        sizeBytes: 512,
      });
    expect(svgRes.status).toBe(400);
    expect(() =>
      validateAndBuildObjectKey(STORE_ID, 'logos', 'image/svg+xml', 512, 'evil.svg'),
    ).toThrow();
  });

  it('locks Manager PIN verification with 423 after 5 failed attempts and records SecurityAuditLog', async () => {
    for (let i = 0; i < 4; i++) {
      const failRes = await request(app)
        .post('/api/auth/verify-pin')
        .set('Authorization', 'Bearer owner-token')
        .send({ pin: '0000' });
      expect(failRes.status).toBe(403);
    }

    const lockTriggerRes = await request(app)
      .post('/api/auth/verify-pin')
      .set('Authorization', 'Bearer owner-token')
      .send({ pin: '0000' });
    expect([403, 423]).toContain(lockTriggerRes.status);

    const blockedRes = await request(app)
      .post('/api/auth/verify-pin')
      .set('Authorization', 'Bearer owner-token')
      .send({ pin: '2580' });
    expect(blockedRes.status).toBe(423);
    expect(blockedRes.body.error).toBe('MANAGER_PIN_LOCKED');

    const auditOwnerRes = await request(app)
      .get('/api/settings/audit-logs')
      .set('Authorization', 'Bearer owner-token');
    expect(auditOwnerRes.status).toBe(200);
    expect(auditOwnerRes.body.logs.length).toBeGreaterThanOrEqual(1);

    const auditCashierRes = await request(app)
      .get('/api/settings/audit-logs')
      .set('Authorization', 'Bearer cashier-token');
    expect(auditCashierRes.status).toBe(403);
  });

  it('blocks cross-store held-cart injection with 403 FORBIDDEN_STORE_ACCESS', async () => {
    const res = await request(app)
      .post('/api/held-carts')
      .set('Authorization', 'Bearer owner-token')
      .send({
        storeId: OTHER_STORE_ID,
        terminalId: '66666666-6666-4666-8666-666666666666',
        label: 'Hijacked Hold',
        items: [
          {
            productId: '55555555-5555-4555-8555-555555555555',
            sku: 'RICE-1KG',
            name: 'Rice',
            unitPricePaise: 10000,
            taxRateBps: 500,
            quantity: '1',
          },
        ],
      });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('FORBIDDEN_STORE_ACCESS');
  });
});
