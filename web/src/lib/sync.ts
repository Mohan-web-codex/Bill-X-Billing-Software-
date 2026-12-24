'use client';

import { syncApi } from './api';
import { isOfflineStandaloneMode } from './auth';
import {
  posDb,
  type LocalCategory,
  type LocalCustomer,
  type LocalHeldCart,
  type LocalInvoiceCache,
  type LocalProduct,
} from './db';

export async function syncPullStore(storeId: string): Promise<{ productsCount: number }> {
  if (isOfflineStandaloneMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    const count = await posDb.products.where('storeId').equals(storeId).count();
    return { productsCount: count };
  }

  const data = await syncApi.pull();

  await posDb.transaction(
    'rw',
    [posDb.categories, posDb.products, posDb.customers, posDb.heldCarts, posDb.invoicesCache, posDb.syncMeta],
    async () => {
      if (data.categories.length > 0) {
        await posDb.categories.bulkPut(data.categories as unknown as LocalCategory[]);
      }
      if (data.products.length > 0) {
        await posDb.products.bulkPut(data.products as unknown as LocalProduct[]);
      }
      if (data.customers.length > 0) {
        await posDb.customers.bulkPut(data.customers as unknown as LocalCustomer[]);
      }
      if (data.heldCarts.length > 0) {
        await posDb.heldCarts.bulkPut(data.heldCarts as unknown as LocalHeldCart[]);
      }
      if (data.invoices.length > 0) {
        await posDb.invoicesCache.bulkPut(data.invoices as unknown as LocalInvoiceCache[]);
      }
      await posDb.syncMeta.put({ key: `last_pull_${storeId}`, value: data.serverTime });
    },
  );

  return { productsCount: data.products.length };
}

export async function getPendingSyncCount(storeId: string): Promise<number> {
  return posDb.offlineInvoices
    .where('storeId')
    .equals(storeId)
    .filter((inv) => inv.syncStatus === 'pending' || inv.syncStatus === 'failed')
    .count();
}

export async function syncPushOfflineQueue(
  storeId: string,
  terminalId: string,
): Promise<{ synced: number; failed: number }> {
  if (isOfflineStandaloneMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { synced: 0, failed: 0 };
  }

  const pending = await posDb.offlineInvoices
    .where('storeId')
    .equals(storeId)
    .filter((inv) => inv.syncStatus === 'pending' || inv.syncStatus === 'failed')
    .toArray();

  if (pending.length === 0) {
    await syncPullStore(storeId);
    return { synced: 0, failed: 0 };
  }

  const payload = {
    terminalId,
    invoices: pending.map((inv) => ({
      storeId: inv.storeId,
      terminalId: inv.terminalId,
      idempotencyKey: inv.idempotencyKey,
      paymentMode: inv.paymentMode,
      customerId: inv.customerId,
      cartDiscountPaise: inv.cartDiscountPaise,
      items: inv.items.map((it) => ({
        productId: it.productId,
        quantity: it.quantity,
        lineDiscountPaise: it.lineDiscountPaise,
      })),
      createdAt: inv.createdAt,
    })),
    heldCarts: [],
  };

  const res = await syncApi.push(payload);
  let synced = 0;
  let failed = 0;

  for (const outcome of res.invoices) {
    if (outcome.status === 'synced' || outcome.status === 'duplicate') {
      await posDb.offlineInvoices.update(outcome.idempotencyKey, {
        syncStatus: 'synced',
        ...(outcome.invoiceNumber ? { invoiceNumber: outcome.invoiceNumber } : {}),
      });
      synced += 1;
    } else {
      await posDb.offlineInvoices.update(outcome.idempotencyKey, {
        syncStatus: 'failed',
        syncError: outcome.error || 'Sync failed',
      });
      failed += 1;
    }
  }

  await syncPullStore(storeId);
  return { synced, failed };
}
