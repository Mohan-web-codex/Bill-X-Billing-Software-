'use client';

import { syncApi } from './api';
import { isOfflineStandaloneMode } from './auth';
import {
  posDb,
  saveOfflineStoreSnapshot,
  type LocalCategory,
  type LocalCustomer,
  type LocalHeldCart,
  type LocalInvoiceCache,
  type LocalProduct,
} from './db';

export function computeBackoffDelayMs(attempts: number): number {
  const clamped = Math.min(Math.max(0, attempts), 4);
  return 2000 * 2 ** clamped;
}

export async function syncPullStore(storeId: string): Promise<{ productsCount: number }> {
  if (isOfflineStandaloneMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    const count = await posDb.products.where('storeId').equals(storeId).count();
    return { productsCount: count };
  }

  const data = await syncApi.pull();

  await saveOfflineStoreSnapshot(storeId, {
    store: data.store,
    settings: data.settings,
  }).catch(() => undefined);

  await posDb.transaction(
    'rw',
    [
      posDb.categories,
      posDb.products,
      posDb.customers,
      posDb.heldCarts,
      posDb.invoicesCache,
      posDb.printers,
      posDb.receiptTemplates,
      posDb.syncMeta,
    ],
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
      if (data.printers) {
        await posDb.printers.where('storeId').equals(storeId).delete();
        if (data.printers.length > 0) {
          await posDb.printers.bulkPut(data.printers);
        }
      }
      if (data.receiptTemplates) {
        await posDb.receiptTemplates.where('storeId').equals(storeId).delete();
        if (data.receiptTemplates.length > 0) {
          await posDb.receiptTemplates.bulkPut(data.receiptTemplates);
        }
      }
      await posDb.syncMeta.put({ key: `last_pull_${storeId}`, value: data.serverTime });
    },
  );

  return { productsCount: data.products.length };
}

export async function getPendingSyncSummary(storeId: string): Promise<{
  pending: number;
  failed: number;
  total: number;
  lastError: string | null;
}> {
  const rows = await posDb.offlineInvoices
    .where('storeId')
    .equals(storeId)
    .filter((inv) => inv.syncStatus === 'pending' || inv.syncStatus === 'failed')
    .toArray();

  let pending = 0;
  let failed = 0;
  let lastError: string | null = null;
  for (const r of rows) {
    if (r.syncStatus === 'failed') {
      failed += 1;
      if (!lastError && r.syncError) lastError = r.syncError;
    } else {
      pending += 1;
    }
  }
  return { pending, failed, total: pending + failed, lastError };
}

export async function getPendingSyncCount(storeId: string): Promise<number> {
  const summary = await getPendingSyncSummary(storeId);
  return summary.total;
}

export async function syncPushOfflineQueue(
  storeId: string,
  terminalId: string,
  options: { forceRetry?: boolean } = {},
): Promise<{ synced: number; failed: number; nextRetryMs: number | null }> {
  if (isOfflineStandaloneMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { synced: 0, failed: 0, nextRetryMs: null };
  }

  const now = Date.now();
  const candidates = await posDb.offlineInvoices
    .where('storeId')
    .equals(storeId)
    .filter((inv) => {
      if (inv.syncStatus === 'synced') return false;
      if (options.forceRetry) return true;
      return !inv.nextRetryAt || inv.nextRetryAt <= now;
    })
    .toArray();

  if (candidates.length === 0) {
    await syncPullStore(storeId);
    const remaining = await getPendingSyncSummary(storeId);
    return {
      synced: 0,
      failed: remaining.failed,
      nextRetryMs: remaining.total > 0 ? 5000 : null,
    };
  }

  const payload = {
    terminalId,
    invoices: candidates.map((inv) => ({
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
  const candidateMap = new Map(candidates.map((c) => [c.idempotencyKey, c]));
  let synced = 0;
  let failed = 0;
  let minNextRetryMs: number | null = null;

  for (const outcome of res.invoices) {
    if (outcome.status === 'synced' || outcome.status === 'duplicate') {
      await posDb.offlineInvoices.update(outcome.idempotencyKey, {
        syncStatus: 'synced',
        syncError: undefined,
        nextRetryAt: undefined,
        ...(outcome.invoiceNumber ? { invoiceNumber: outcome.invoiceNumber } : {}),
      });
      synced += 1;
    } else {
      const prev = candidateMap.get(outcome.idempotencyKey);
      const nextAttempts = (prev?.syncAttempts ?? 0) + 1;
      const delayMs = computeBackoffDelayMs(nextAttempts);
      if (minNextRetryMs === null || delayMs < minNextRetryMs) {
        minNextRetryMs = delayMs;
      }
      await posDb.offlineInvoices.update(outcome.idempotencyKey, {
        syncStatus: 'failed',
        syncError: outcome.error || 'Sync conflict — verify stock or product status',
        syncAttempts: nextAttempts,
        lastAttemptAt: new Date().toISOString(),
        nextRetryAt: Date.now() + delayMs,
      });
      failed += 1;
    }
  }

  await syncPullStore(storeId);
  return { synced, failed, nextRetryMs: minNextRetryMs };
}
