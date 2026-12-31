import crypto from 'node:crypto';
import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { resetEnvCache } from '../config/env';
import { prisma } from '../lib/prisma';
import { setTestTokenVerifier } from '../middleware/auth';

/**
 * Live Neon PostgreSQL integration tests.
 * Scopes cleanup strictly to test-created storeId/authUserId records so seeded data stays intact.
 */
describe('Neon Postgres Live Integration (scoped cleanup)', () => {
  const app = createApp();
  const testAuthUserId = `test-int-${crypto.randomUUID()}`;
  const testEmail = `${testAuthUserId}@billix.test`;
  let createdStoreId: string | null = null;
  let createdProfileId: string | null = null;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    resetEnvCache();
    setTestTokenVerifier(async (token) => {
      if (token === 'live-int-token') {
        return { sub: testAuthUserId, email: testEmail, name: 'Integration Tester' };
      }
      throw new Error('Unauthorized');
    });
    await prisma.$connect();
  });

  afterAll(async () => {
    if (createdStoreId) {
      await prisma.securityAuditLog.deleteMany({ where: { storeId: createdStoreId } });
      await prisma.stockLedger.deleteMany({ where: { storeId: createdStoreId } });
      await prisma.creditNote.deleteMany({ where: { storeId: createdStoreId } });
      await prisma.invoiceItem.deleteMany({ where: { invoice: { storeId: createdStoreId } } });
      await prisma.invoice.deleteMany({ where: { storeId: createdStoreId } });
      await prisma.heldCart.deleteMany({ where: { storeId: createdStoreId } });
      await prisma.printerDevice.deleteMany({ where: { storeId: createdStoreId } });
      await prisma.receiptTemplate.deleteMany({ where: { storeId: createdStoreId } });
      await prisma.product.deleteMany({ where: { storeId: createdStoreId } });
      await prisma.category.deleteMany({ where: { storeId: createdStoreId } });
      await prisma.storeSettings.deleteMany({ where: { storeId: createdStoreId } });
      await prisma.terminal.deleteMany({ where: { storeId: createdStoreId } });
      await prisma.store.deleteMany({ where: { id: createdStoreId } });
    }
    if (createdProfileId) {
      await prisma.recoveryCode.deleteMany({ where: { userProfileId: createdProfileId } });
      await prisma.userProfile.deleteMany({ where: { id: createdProfileId } });
    } else {
      await prisma.userProfile.deleteMany({ where: { authUserId: testAuthUserId } });
    }
    await prisma.$disconnect();
  });

  it('onboards a test store, creates category/product/ledger, checks out, and voids safely', async () => {
    const onboardRes = await request(app)
      .post('/api/store/onboarding')
      .set('Authorization', 'Bearer live-int-token')
      .send({
        name: 'Integration Test Store',
        address: '123 Test Street, Chennai 600001',
        phone: '+919876500001',
        upiVpa: 'teststore@upi',
      });

    expect(onboardRes.status).toBe(200);
    createdStoreId = onboardRes.body.store.id;
    const terminalId = onboardRes.body.terminal.id;

    const profile = await prisma.userProfile.findUniqueOrThrow({
      where: { authUserId: testAuthUserId },
    });
    createdProfileId = profile.id;
    await prisma.userProfile.update({
      where: { id: profile.id },
      data: { managerPinHash: await argon2.hash('2580', { type: argon2.argon2id }) },
    });

    const catRes = await request(app)
      .post('/api/categories')
      .set('Authorization', 'Bearer live-int-token')
      .send({ storeId: createdStoreId, name: 'Test Beverages', lowStockThreshold: 5 });
    expect(catRes.status).toBe(201);

    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', 'Bearer live-int-token')
      .send({
        storeId: createdStoreId,
        categoryId: catRes.body.category.id,
        sku: 'INT-TEA-01',
        name: 'Integration Tea',
        costPricePaise: 5000,
        sellingPricePaise: 7500,
        mrpPaise: 8000,
        taxRateBps: 500,
        hsnCode: '0902',
        openingStockQty: 10,
      });
    expect(prodRes.status).toBe(201);
    expect(prodRes.body.product.currentStockQty).toBe(10);

    const invRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', 'Bearer live-int-token')
      .send({
        storeId: createdStoreId,
        terminalId,
        idempotencyKey: `int-${crypto.randomUUID()}`,
        paymentMode: 'QR_ONLINE',
        items: [{ productId: prodRes.body.product.id, quantity: 2 }],
      });
    expect(invRes.status).toBe(201);
    expect(invRes.body.upiUri).toContain('upi://pay?');

    const voidRes = await request(app)
      .post(`/api/invoices/${invRes.body.invoice.id}/void`)
      .set('Authorization', 'Bearer live-int-token')
      .send({ reason: 'Integration void test', managerPin: '2580' });
    expect(voidRes.status).toBe(200);
    expect(voidRes.body.invoice.status).toBe('VOIDED');
  });
});
