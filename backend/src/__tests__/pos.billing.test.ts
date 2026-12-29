import crypto from 'node:crypto';
import argon2 from 'argon2';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { InvoiceStatus, PaymentMode, Prisma, StockReason, TaxMode, UserRole } from '@prisma/client';

const STORE_ID = '11111111-1111-4111-8111-111111111111';
const TERMINAL_ID = '22222222-2222-4222-8222-222222222222';
const OWNER_ID = '33333333-3333-4333-8333-333333333333';
const CATEGORY_ID = '44444444-4444-4444-8444-444444444444';
const PROD_RICE_ID = '55555555-5555-4555-8555-555555555555';
const PROD_SUGAR_ID = '66666666-6666-4666-8666-666666666666';

let ownerPinHash = '';

interface MemLedgerRow {
  id: string;
  storeId: string;
  productId: string;
  terminalId: string | null;
  deltaQty: Prisma.Decimal;
  reason: StockReason;
  refInvoiceId: string | null;
  note: string;
  createdBy: string;
  createdAt: Date;
}

interface MemInvoice {
  id: string;
  storeId: string;
  terminalId: string;
  invoiceNumber: string;
  idempotencyKey: string;
  status: InvoiceStatus;
  paymentMode: PaymentMode;
  subtotalPaise: number;
  taxPaise: number;
  discountPaise: number;
  totalPaise: number;
  customerId: string | null;
  cashierId: string;
  createdAt: Date;
  syncedAt: Date | null;
  items: Array<{
    id: string;
    invoiceId: string;
    productId: string;
    itemNameSnapshot: string;
    skuSnapshot: string;
    unitPricePaiseSnapshot: number;
    costPricePaiseSnapshot: number;
    taxRateBpsSnapshot: number;
    quantity: Prisma.Decimal;
    lineTotalPaise: number;
  }>;
  creditNotes: Array<{
    id: string;
    storeId: string;
    originalInvoiceId: string;
    reason: string;
    refundAmountPaise: number;
    approvedByManagerId: string;
    createdAt: Date;
  }>;
}

const mem = {
  owner: {} as Record<string, unknown>,
  store: {
    id: STORE_ID,
    ownerId: OWNER_ID,
    name: 'Billix Test Mart',
    address: '10 Anna Salai, Chennai',
    phone: '+919876543210',
    gstin: '33AABCU9603R1ZM',
    upiVpa: 'billix@okaxis',
    logoUrl: null,
    currency: 'INR',
    taxMode: TaxMode.INCLUSIVE,
    defaultTerminalPrefix: 'W',
    onboardingCompleted: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  terminal: {
    id: TERMINAL_ID,
    storeId: STORE_ID,
    code: 'W1',
    type: 'WEB',
    lastSyncedAt: null,
    createdAt: new Date(),
  },
  category: {
    id: CATEGORY_ID,
    storeId: STORE_ID,
    name: 'Groceries',
    lowStockThreshold: 10,
  },
  products: [] as Array<Record<string, unknown>>,
  ledger: [] as MemLedgerRow[],
  invoices: [] as MemInvoice[],
  creditNotes: [] as MemInvoice['creditNotes'],
};

function computeStock(productId: string): number {
  return mem.ledger
    .filter((r) => r.storeId === STORE_ID && r.productId === productId)
    .reduce((acc, r) => acc + Number(r.deltaQty), 0);
}

vi.mock('../lib/prisma', () => {
  const client: Record<string, unknown> = {
    $queryRaw: vi.fn(async () => [{ id: PROD_RICE_ID }]),
    userProfile: {
      findUnique: vi.fn(async ({ where }: { where: { authUserId?: string } }) =>
        where.authUserId === 'auth-owner-pos' ? mem.owner : null,
      ),
      findMany: vi.fn(async () => [mem.owner]),
    },
    store: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === STORE_ID ? mem.store : null,
      ),
    },
    terminal: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; storeId: string } }) =>
        where.id === TERMINAL_ID && where.storeId === STORE_ID ? mem.terminal : null,
      ),
    },
    product: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; storeId: string } }) =>
        mem.products.find((p) => p.id === where.id && p.storeId === where.storeId) ?? null,
      ),
      findMany: vi.fn(async ({ where }: { where: { id?: { in: string[] }; storeId: string } }) => {
        const list = mem.products.filter((p) => p.storeId === where.storeId);
        if (where.id?.in) {
          return list.filter((p) => where.id!.in.includes(String(p.id)));
        }
        return list;
      }),
    },
    stockLedger: {
      groupBy: vi.fn(async ({ where }: { where: { productId?: { in: string[] } } }) => {
        const ids = where.productId?.in ?? mem.products.map((p) => String(p.id));
        return ids.map((productId) => ({
          productId,
          _sum: { deltaQty: new Prisma.Decimal(computeStock(productId)) },
        }));
      }),
      aggregate: vi.fn(async ({ where }: { where: { productId: string } }) => ({
        _sum: { deltaQty: new Prisma.Decimal(computeStock(where.productId)) },
      })),
      create: vi.fn(async ({ data }: { data: Omit<MemLedgerRow, 'id' | 'createdAt'> }) => {
        const row: MemLedgerRow = {
          id: crypto.randomUUID(),
          ...data,
          createdAt: new Date(),
        };
        mem.ledger.push(row);
        return row;
      }),
      createMany: vi.fn(async ({ data }: { data: Array<Omit<MemLedgerRow, 'id' | 'createdAt'>> }) => {
        for (const item of data) {
          mem.ledger.push({
            id: crypto.randomUUID(),
            ...item,
            createdAt: new Date(),
          });
        }
        return { count: data.length };
      }),
      findMany: vi.fn(async ({ where }: { where: { productId: string } }) =>
        mem.ledger
          .filter((r) => r.productId === where.productId)
          .map((r) => ({ ...r, creator: { id: OWNER_ID, name: 'Owner', role: 'OWNER' }, refInvoice: null })),
      ),
    },
    invoice: {
      findUnique: vi.fn(async ({ where }: { where: { idempotencyKey: string } }) => {
        const inv = mem.invoices.find((i) => i.idempotencyKey === where.idempotencyKey);
        if (!inv) return null;
        return {
          ...inv,
          terminal: mem.terminal,
          customer: null,
          cashier: { id: OWNER_ID, name: 'Owner', role: 'OWNER' },
          store: { id: STORE_ID, name: mem.store.name, upiVpa: mem.store.upiVpa },
        };
      }),
      findFirst: vi.fn(async ({ where }: { where: { id?: string; invoiceNumber?: { startsWith: string } } }) => {
        if (where.id) {
          return mem.invoices.find((i) => i.id === where.id) ?? null;
        }
        if (where.invoiceNumber?.startsWith) {
          const matching = mem.invoices
            .filter((i) => i.invoiceNumber.startsWith(where.invoiceNumber!.startsWith))
            .sort((a, b) => b.invoiceNumber.localeCompare(a.invoiceNumber));
          return matching[0] ?? null;
        }
        return null;
      }),
      findMany: vi.fn(async ({ where }: { where: { status?: { not?: InvoiceStatus } } }) => {
        return mem.invoices
          .filter((i) => (where.status?.not ? i.status !== where.status.not : true))
          .map((i) => ({
            ...i,
            customer: null,
            terminal: { code: mem.terminal.code },
          }));
      }),
      aggregate: vi.fn(async ({ where }: { where: { status?: { not?: InvoiceStatus }; createdAt?: { gte?: Date; lte?: Date } } }) => {
        const filtered = mem.invoices.filter((i) => {
          if (where.status?.not && i.status === where.status.not) return false;
          if (where.createdAt?.gte && i.createdAt < where.createdAt.gte) return false;
          if (where.createdAt?.lte && i.createdAt > where.createdAt.lte) return false;
          return true;
        });
        return {
          _sum: {
            totalPaise: filtered.reduce((acc, i) => acc + i.totalPaise, 0),
          },
        };
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const invoiceId = crypto.randomUUID();
        const rawItems = (data.items as { create: Array<Record<string, unknown>> }).create;
        const inv: MemInvoice = {
          id: invoiceId,
          storeId: String(data.storeId),
          terminalId: String(data.terminalId),
          invoiceNumber: String(data.invoiceNumber),
          idempotencyKey: String(data.idempotencyKey),
          status: data.status as InvoiceStatus,
          paymentMode: data.paymentMode as PaymentMode,
          subtotalPaise: Number(data.subtotalPaise),
          taxPaise: Number(data.taxPaise),
          discountPaise: Number(data.discountPaise),
          totalPaise: Number(data.totalPaise),
          customerId: (data.customerId as string | null) ?? null,
          cashierId: String(data.cashierId),
          createdAt: (data.createdAt as Date) ?? new Date(),
          syncedAt: (data.syncedAt as Date | null) ?? null,
          items: rawItems.map((it) => ({
            id: crypto.randomUUID(),
            invoiceId,
            productId: String(it.productId),
            itemNameSnapshot: String(it.itemNameSnapshot),
            skuSnapshot: String(it.skuSnapshot),
            unitPricePaiseSnapshot: Number(it.unitPricePaiseSnapshot),
            costPricePaiseSnapshot: Number(it.costPricePaiseSnapshot),
            taxRateBpsSnapshot: Number(it.taxRateBpsSnapshot),
            quantity: it.quantity as Prisma.Decimal,
            lineTotalPaise: Number(it.lineTotalPaise),
          })),
          creditNotes: [],
        };
        mem.invoices.push(inv);
        return {
          ...inv,
          terminal: mem.terminal,
          customer: null,
          cashier: { id: OWNER_ID, name: 'Owner', role: 'OWNER' },
          store: { id: STORE_ID, name: mem.store.name, upiVpa: mem.store.upiVpa },
        };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { status: InvoiceStatus } }) => {
        const inv = mem.invoices.find((i) => i.id === where.id)!;
        inv.status = data.status;
        return inv;
      }),
    },
    invoiceItem: {
      findMany: vi.fn(async () =>
        mem.invoices
          .filter((i) => i.status !== InvoiceStatus.VOIDED)
          .flatMap((i) => i.items.map((it) => ({ productId: it.productId }))),
      ),
    },
    creditNote: {
      create: vi.fn(async ({ data }: { data: Omit<MemInvoice['creditNotes'][number], 'id' | 'createdAt'> }) => {
        const cn = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        mem.creditNotes.push(cn);
        const inv = mem.invoices.find((i) => i.id === data.originalInvoiceId);
        inv?.creditNotes.push(cn);
        return cn;
      }),
    },
  };
  client.$transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(client));
  return { prisma: client };
});

import { createApp } from '../app';
import { setTestTokenVerifier } from '../middleware/auth';

describe('POS Stock Ledger, Cash/QR Checkout, Idempotency, Void & Analytics', () => {
  const app = createApp();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    ownerPinHash = await argon2.hash('2580', { type: argon2.argon2id });
    mem.owner = {
      id: OWNER_ID,
      authUserId: 'auth-owner-pos',
      email: 'owner@pos.local',
      name: 'Owner',
      role: UserRole.OWNER,
      storeId: STORE_ID,
      managerPinHash: ownerPinHash,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    setTestTokenVerifier(async (token) => {
      if (token === 'pos-owner') {
        return { sub: 'auth-owner-pos', email: 'owner@pos.local', name: 'Owner' };
      }
      throw new Error('Unauthorized');
    });
  });

  beforeEach(() => {
    mem.products = [
      {
        id: PROD_RICE_ID,
        storeId: STORE_ID,
        categoryId: CATEGORY_ID,
        category: mem.category,
        sku: 'RICE-1KG',
        barcode: '8901001000011',
        name: 'Basmati Rice 1kg',
        unitType: 'pcs',
        allowDecimalQty: false,
        boxToUnitFactor: null,
        costPricePaise: 10000,
        sellingPricePaise: 13500,
        mrpPaise: 14500,
        taxRateBps: 500,
        hsnCode: '100630',
        lowStockThresholdOverride: 5,
        isActive: true,
      },
      {
        id: PROD_SUGAR_ID,
        storeId: STORE_ID,
        categoryId: CATEGORY_ID,
        category: mem.category,
        sku: 'SUGAR-KG',
        barcode: '8901001000028',
        name: 'Loose Sugar (kg)',
        unitType: 'kg',
        allowDecimalQty: true,
        boxToUnitFactor: null,
        costPricePaise: 4000,
        sellingPricePaise: 5000,
        mrpPaise: 5500,
        taxRateBps: 500,
        hsnCode: '170199',
        lowStockThresholdOverride: null,
        isActive: true,
      },
    ];
    mem.ledger = [
      {
        id: crypto.randomUUID(),
        storeId: STORE_ID,
        productId: PROD_RICE_ID,
        terminalId: TERMINAL_ID,
        deltaQty: new Prisma.Decimal(10),
        reason: StockReason.OPENING,
        refInvoiceId: null,
        note: 'Opening',
        createdBy: OWNER_ID,
        createdAt: new Date(),
      },
      {
        id: crypto.randomUUID(),
        storeId: STORE_ID,
        productId: PROD_SUGAR_ID,
        terminalId: TERMINAL_ID,
        deltaQty: new Prisma.Decimal(20),
        reason: StockReason.OPENING,
        refInvoiceId: null,
        note: 'Opening',
        createdBy: OWNER_ID,
        createdAt: new Date(),
      },
    ];
    mem.invoices = [];
    mem.creditNotes = [];
  });

  it('computes live stock via append-only StockLedger SUM and records PURCHASE', async () => {
    const purchaseRes = await request(app)
      .post('/api/inventory/ledger')
      .set('Authorization', 'Bearer pos-owner')
      .send({
        storeId: STORE_ID,
        productId: PROD_RICE_ID,
        deltaQty: 5,
        reason: 'PURCHASE',
        note: 'Restock',
      });
    expect(purchaseRes.status).toBe(201);
    expect(purchaseRes.body.currentStockQty).toBe(15);
  });

  it('processes CASH and QR_ONLINE checkouts with idempotency and UPI URI', async () => {
    const cashKey = 'idem-cash-0001';
    const cashRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', 'Bearer pos-owner')
      .send({
        storeId: STORE_ID,
        terminalId: TERMINAL_ID,
        idempotencyKey: cashKey,
        paymentMode: 'CASH',
        items: [{ productId: PROD_RICE_ID, quantity: 2 }],
      });

    expect(cashRes.status).toBe(201);
    expect(cashRes.body.duplicate).toBe(false);
    expect(cashRes.body.upiUri).toBeNull();
    expect(cashRes.body.invoice.totalPaise).toBe(27000);
    expect(cashRes.body.invoice.invoiceNumber).toMatch(/^W1-\d{2}-0001$/);
    expect(computeStock(PROD_RICE_ID)).toBe(8);

    // Replay with same idempotencyKey must NOT deduct stock twice
    const replayRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', 'Bearer pos-owner')
      .send({
        storeId: STORE_ID,
        terminalId: TERMINAL_ID,
        idempotencyKey: cashKey,
        paymentMode: 'CASH',
        items: [{ productId: PROD_RICE_ID, quantity: 2 }],
      });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.duplicate).toBe(true);
    expect(computeStock(PROD_RICE_ID)).toBe(8);

    // QR_ONLINE with decimal kg qty
    const qrRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', 'Bearer pos-owner')
      .send({
        storeId: STORE_ID,
        terminalId: TERMINAL_ID,
        idempotencyKey: 'idem-qr-0002',
        paymentMode: 'QR_ONLINE',
        items: [{ productId: PROD_SUGAR_ID, quantity: '1.5' }],
      });
    expect(qrRes.status).toBe(201);
    expect(qrRes.body.invoice.totalPaise).toBe(7500);
    expect(qrRes.body.upiUri).toContain('upi://pay?');
    expect(qrRes.body.upiUri).toContain('am=75.00');
    expect(computeStock(PROD_SUGAR_ID)).toBe(18.5);
  });

  it('rejects overselling with 409 INSUFFICIENT_STOCK', async () => {
    const res = await request(app)
      .post('/api/invoices')
      .set('Authorization', 'Bearer pos-owner')
      .send({
        storeId: STORE_ID,
        terminalId: TERMINAL_ID,
        idempotencyKey: 'idem-oversell-001',
        paymentMode: 'CASH',
        items: [{ productId: PROD_RICE_ID, quantity: 99 }],
      });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('INSUFFICIENT_STOCK');
    expect(computeStock(PROD_RICE_ID)).toBe(10);
  });

  it('requires Manager PIN to void an invoice and appends VOID_REVERSAL stock', async () => {
    const invRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', 'Bearer pos-owner')
      .send({
        storeId: STORE_ID,
        terminalId: TERMINAL_ID,
        idempotencyKey: 'idem-void-test-001',
        paymentMode: 'CASH',
        items: [{ productId: PROD_RICE_ID, quantity: 3 }],
      });
    const invoiceId = invRes.body.invoice.id;
    expect(computeStock(PROD_RICE_ID)).toBe(7);

    const badPinRes = await request(app)
      .post(`/api/invoices/${invoiceId}/void`)
      .set('Authorization', 'Bearer pos-owner')
      .send({ reason: 'Customer cancelled', managerPin: '0000' });
    expect(badPinRes.status).toBe(403);

    const voidRes = await request(app)
      .post(`/api/invoices/${invoiceId}/void`)
      .set('Authorization', 'Bearer pos-owner')
      .send({ reason: 'Customer cancelled', managerPin: '2580' });
    expect(voidRes.status).toBe(200);
    expect(voidRes.body.invoice.status).toBe('VOIDED');
    expect(voidRes.body.creditNote.refundAmountPaise).toBe(40500);
    expect(computeStock(PROD_RICE_ID)).toBe(10);
  });

  it('computes month-wise analytics overview KPIs, payment split, and leaderboard', async () => {
    await request(app)
      .post('/api/invoices')
      .set('Authorization', 'Bearer pos-owner')
      .send({
        storeId: STORE_ID,
        terminalId: TERMINAL_ID,
        idempotencyKey: 'idem-ana-1',
        paymentMode: 'CASH',
        items: [{ productId: PROD_RICE_ID, quantity: 2 }],
      });
    await request(app)
      .post('/api/invoices')
      .set('Authorization', 'Bearer pos-owner')
      .send({
        storeId: STORE_ID,
        terminalId: TERMINAL_ID,
        idempotencyKey: 'idem-ana-2',
        paymentMode: 'QR_ONLINE',
        items: [{ productId: PROD_SUGAR_ID, quantity: 2 }],
      });

    const month = new Date().toISOString().slice(0, 7);
    const res = await request(app)
      .get(`/api/analytics/overview?month=${month}`)
      .set('Authorization', 'Bearer pos-owner')
      .set('Accept-Encoding', 'gzip');

    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.headers['x-response-time']).toMatch(/ms$/);
    expect(res.headers['server-timing']).toContain('db;dur=');
    expect(res.body.kpis.totalSalesPaise).toBe(37000);
    expect(res.body.kpis.totalOrders).toBe(2);
    expect(res.body.kpis.grossProfitPaise).toBe(9000); // (27000-20000) + (10000-8000)
    expect(res.body.paymentSplit.cashPaise).toBe(27000);
    expect(res.body.paymentSplit.qrPaise).toBe(10000);
    expect(res.body.mostPurchased.length).toBe(2);
  });

  it('batches multi-item stock deductions into createMany on checkout and void', async () => {
    const { prisma } = await import('../lib/prisma');
    const createManySpy = prisma.stockLedger.createMany as unknown as ReturnType<typeof vi.fn>;
    createManySpy.mockClear();

    const invRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', 'Bearer pos-owner')
      .send({
        storeId: STORE_ID,
        terminalId: TERMINAL_ID,
        idempotencyKey: 'idem-batch-001',
        paymentMode: 'CASH',
        items: [
          { productId: PROD_RICE_ID, quantity: 2 },
          { productId: PROD_SUGAR_ID, quantity: '1.5' },
        ],
      });
    expect(invRes.status).toBe(201);
    expect(createManySpy).toHaveBeenCalledTimes(1);
    expect(computeStock(PROD_RICE_ID)).toBe(8);
    expect(computeStock(PROD_SUGAR_ID)).toBe(18.5);

    const voidRes = await request(app)
      .post(`/api/invoices/${invRes.body.invoice.id}/void`)
      .set('Authorization', 'Bearer pos-owner')
      .send({ reason: 'Batched reversal test', managerPin: '2580' });
    expect(voidRes.status).toBe(200);
    expect(createManySpy).toHaveBeenCalledTimes(2);
    expect(computeStock(PROD_RICE_ID)).toBe(10);
    expect(computeStock(PROD_SUGAR_ID)).toBe(20);
  });
});
