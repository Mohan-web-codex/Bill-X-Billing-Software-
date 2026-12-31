'use client';

import Dexie, { type Table } from 'dexie';
import type {
  BillPaperWidth,
  PaymentMode,
  PrinterConnectionType,
  PrinterDeviceDTO,
  ReceiptTemplateDTO,
  SupportedLanguage,
  TaxMode,
  UnitType,
} from '@billix/shared';

export interface LocalPairedDevice {
  printerId: string;
  storeId: string;
  connectionType: PrinterConnectionType;
  deviceName: string;
  vendorId?: number;
  productId?: number;
  bluetoothDeviceId?: string;
  updatedAt: string;
}

export interface LocalCategory {
  id: string;
  storeId: string;
  name: string;
  lowStockThreshold: number | null;
}

export interface LocalProduct {
  id: string;
  storeId: string;
  categoryId: string;
  categoryName: string;
  sku: string;
  barcode: string | null;
  name: string;
  unitType: UnitType;
  allowDecimalQty: boolean;
  boxToUnitFactor: number | null;
  costPricePaise: number;
  sellingPricePaise: number;
  mrpPaise: number;
  taxRateBps: number;
  hsnCode: string;
  batchNo: string | null;
  expiryDate: string | null;
  lowStockThresholdOverride: number | null;
  effectiveLowStockThreshold: number;
  currentStockQty: number;
  isActive: boolean;
  updatedAt: string;
}

export interface LocalCustomer {
  id: string;
  storeId: string;
  name: string;
  phone: string;
  creditBalancePaise: number;
}

export interface LocalHeldCartItem {
  productId: string;
  sku: string;
  name: string;
  unitPricePaise: number;
  taxRateBps: number;
  quantity: string;
  lineDiscountPaise: number;
}

export interface LocalHeldCart {
  id: string;
  storeId: string;
  terminalId: string;
  label: string;
  itemsJson: LocalHeldCartItem[];
  updatedAt: string;
}

export interface LocalOfflineInvoice {
  idempotencyKey: string;
  storeId: string;
  terminalId: string;
  invoiceNumber: string;
  paymentMode: PaymentMode;
  customerId: string | null;
  cartDiscountPaise: number;
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
  items: Array<{
    productId: string;
    name: string;
    sku: string;
    quantity: string;
    unitPricePaise: number;
    taxRateBps: number;
    lineDiscountPaise: number;
    lineTotalPaise: number;
  }>;
  createdAt: string;
  syncStatus: 'pending' | 'synced' | 'failed';
  syncError?: string;
  syncAttempts?: number;
  lastAttemptAt?: string;
  nextRetryAt?: number;
}

export interface LocalInvoiceCache {
  id: string;
  storeId: string;
  invoiceNumber: string;
  status: string;
  paymentMode: PaymentMode;
  subtotalPaise: number;
  taxPaise: number;
  discountPaise: number;
  totalPaise: number;
  customerName?: string;
  createdAt: string;
  items: Array<{
    productId: string;
    itemNameSnapshot: string;
    skuSnapshot: string;
    unitPricePaiseSnapshot: number;
    taxRateBpsSnapshot: number;
    quantity: number;
    lineTotalPaise: number;
  }>;
}

export interface LocalStoreMeta {
  key: string;
  value: unknown;
}

class BillixPosDatabase extends Dexie {
  categories!: Table<LocalCategory, string>;
  products!: Table<LocalProduct, string>;
  customers!: Table<LocalCustomer, string>;
  heldCarts!: Table<LocalHeldCart, string>;
  offlineInvoices!: Table<LocalOfflineInvoice, string>;
  invoicesCache!: Table<LocalInvoiceCache, string>;
  printers!: Table<PrinterDeviceDTO, string>;
  receiptTemplates!: Table<ReceiptTemplateDTO, string>;
  pairedDevices!: Table<LocalPairedDevice, string>;
  syncMeta!: Table<LocalStoreMeta, string>;

  constructor() {
    super('billix_pos_v1');
    this.version(1).stores({
      categories: 'id, storeId, name',
      products: 'id, storeId, categoryId, sku, barcode, name, isActive',
      customers: 'id, storeId, name, phone',
      heldCarts: 'id, storeId, terminalId, updatedAt',
      offlineInvoices: 'idempotencyKey, storeId, syncStatus, createdAt',
      invoicesCache: 'id, storeId, invoiceNumber, createdAt',
      syncMeta: 'key',
    });
    this.version(2).stores({
      categories: 'id, storeId, name',
      products: 'id, storeId, categoryId, sku, barcode, name, isActive',
      customers: 'id, storeId, name, phone',
      heldCarts: 'id, storeId, terminalId, updatedAt',
      offlineInvoices: 'idempotencyKey, storeId, syncStatus, createdAt, nextRetryAt',
      invoicesCache: 'id, storeId, invoiceNumber, createdAt',
      syncMeta: 'key',
    });
    this.version(3).stores({
      categories: 'id, storeId, name',
      products: 'id, storeId, categoryId, sku, barcode, name, isActive',
      customers: 'id, storeId, name, phone',
      heldCarts: 'id, storeId, terminalId, updatedAt',
      offlineInvoices: 'idempotencyKey, storeId, syncStatus, createdAt, nextRetryAt',
      invoicesCache: 'id, storeId, invoiceNumber, createdAt',
      printers: 'id, storeId, isDefault, connectionType',
      receiptTemplates: 'id, storeId, isDefault, language',
      pairedDevices: 'printerId, storeId, connectionType',
      syncMeta: 'key',
    });
    this.version(4).stores({
      categories: 'id, storeId, name',
      products:
        'id, storeId, [storeId+isActive], [storeId+categoryId], [storeId+barcode], [storeId+sku], categoryId, sku, barcode, name, isActive',
      customers: 'id, storeId, name, phone',
      heldCarts: 'id, storeId, terminalId, updatedAt',
      offlineInvoices: 'idempotencyKey, storeId, [storeId+syncStatus], syncStatus, createdAt, nextRetryAt',
      invoicesCache: 'id, storeId, invoiceNumber, createdAt',
      printers: 'id, storeId, [storeId+isDefault], isDefault, connectionType',
      receiptTemplates: 'id, storeId, [storeId+isDefault], isDefault, language',
      pairedDevices: 'printerId, storeId, connectionType',
      syncMeta: 'key',
    });
  }
}

export const posDb = new BillixPosDatabase();

export async function saveOfflineStoreSnapshot(storeId: string, snapshot: unknown): Promise<void> {
  await posDb.syncMeta.put({ key: `store_snapshot_${storeId}`, value: snapshot });
}

export async function loadOfflineStoreSnapshot<T>(storeId: string): Promise<T | null> {
  const row = await posDb.syncMeta.get(`store_snapshot_${storeId}`);
  return (row?.value as T | undefined) ?? null;
}

export const STANDALONE_STORE_ID = '00000000-0000-4000-8000-000000000001';
export const STANDALONE_TERMINAL_ID = '00000000-0000-4000-8000-000000000002';

export interface StandaloneStoreConfig {
  id: string;
  name: string;
  address: string;
  phone: string;
  gstin: string | null;
  upiVpa: string;
  taxMode: TaxMode;
  settings: {
    billPaperWidth: BillPaperWidth;
    billHeaderText: string;
    billFooterText: string;
    showLogo: boolean;
    showGstin: boolean;
    showSku: boolean;
    appLanguage: SupportedLanguage;
    billLanguage: SupportedLanguage;
    syncEnabled: boolean;
  };
}

export async function searchLocalProducts(
  storeId: string,
  searchQuery: string,
  categoryId?: string,
): Promise<LocalProduct[]> {
  const q = searchQuery.trim().toLowerCase();
  const baseRows =
    categoryId && categoryId !== 'all'
      ? await posDb.products.where('[storeId+categoryId]').equals([storeId, categoryId]).toArray()
      : await posDb.products.where('storeId').equals(storeId).toArray();

  return baseRows.filter((p) => {
    if (!p.isActive) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      (p.barcode ? p.barcode.toLowerCase().includes(q) : false)
    );
  });
}

export async function findLocalProductByBarcode(
  storeId: string,
  code: string,
): Promise<LocalProduct | undefined> {
  const trimmed = code.trim();
  if (!trimmed) return undefined;
  const upper = trimmed.toUpperCase();
  const exactBarcode = await posDb.products
    .where('[storeId+barcode]')
    .equals([storeId, trimmed])
    .first();
  if (exactBarcode && exactBarcode.isActive) return exactBarcode;
  const exactSku = await posDb.products
    .where('[storeId+sku]')
    .equals([storeId, upper])
    .first();
  if (exactSku && exactSku.isActive) return exactSku;

  const clean = trimmed.toLowerCase();
  const all = await posDb.products.where('storeId').equals(storeId).toArray();
  return all.find(
    (p) =>
      p.isActive &&
      ((p.barcode && p.barcode.toLowerCase() === clean) || p.sku.toLowerCase() === clean),
  );
}

export async function seedStandaloneDemoData(): Promise<StandaloneStoreConfig> {
  const storeConfig: StandaloneStoreConfig = {
    id: STANDALONE_STORE_ID,
    name: 'Billix Standalone Mart',
    address: '42 Anna Salai, Teynampet, Chennai 600018',
    phone: '+919876543210',
    gstin: '33AABCU9603R1ZM',
    upiVpa: 'billixmart@okaxis',
    taxMode: 'INCLUSIVE',
    settings: {
      billPaperWidth: '80mm',
      billHeaderText: 'BILLIX STANDALONE MART',
      billFooterText: 'Thank you for shopping with us!',
      showLogo: true,
      showGstin: true,
      showSku: false,
      appLanguage: 'en',
      billLanguage: 'en',
      syncEnabled: false,
    },
  };

  await posDb.syncMeta.put({ key: 'standalone_store', value: storeConfig });

  const existingCount = await posDb.products.where('storeId').equals(STANDALONE_STORE_ID).count();
  if (existingCount > 0) return storeConfig;

  const catGroceriesId = '00000000-0000-4000-8000-000000000101';
  const catBevId = '00000000-0000-4000-8000-000000000102';
  const catDairyId = '00000000-0000-4000-8000-000000000103';

  await posDb.categories.bulkPut([
    { id: catGroceriesId, storeId: STANDALONE_STORE_ID, name: 'Groceries & Staples', lowStockThreshold: 10 },
    { id: catBevId, storeId: STANDALONE_STORE_ID, name: 'Beverages', lowStockThreshold: 12 },
    { id: catDairyId, storeId: STANDALONE_STORE_ID, name: 'Dairy & Snacks', lowStockThreshold: 8 },
  ]);

  const now = new Date().toISOString();
  await posDb.products.bulkPut([
    {
      id: '00000000-0000-4000-8000-000000000201',
      storeId: STANDALONE_STORE_ID,
      categoryId: catGroceriesId,
      categoryName: 'Groceries & Staples',
      sku: 'GRC-RICE-1KG',
      barcode: '8901001000011',
      name: 'India Gate Basmati Rice 1kg',
      unitType: 'pcs',
      allowDecimalQty: false,
      boxToUnitFactor: 20,
      costPricePaise: 11200,
      sellingPricePaise: 13500,
      mrpPaise: 14500,
      taxRateBps: 500,
      hsnCode: '100630',
      batchNo: null,
      expiryDate: null,
      lowStockThresholdOverride: null,
      effectiveLowStockThreshold: 10,
      currentStockQty: 40,
      isActive: true,
      updatedAt: now,
    },
    {
      id: '00000000-0000-4000-8000-000000000202',
      storeId: STANDALONE_STORE_ID,
      categoryId: catGroceriesId,
      categoryName: 'Groceries & Staples',
      sku: 'GRC-SUGAR-KG',
      barcode: '8901001000028',
      name: 'Loose White Sugar (per kg)',
      unitType: 'kg',
      allowDecimalQty: true,
      boxToUnitFactor: null,
      costPricePaise: 4100,
      sellingPricePaise: 4800,
      mrpPaise: 5200,
      taxRateBps: 500,
      hsnCode: '170199',
      batchNo: null,
      expiryDate: null,
      lowStockThresholdOverride: null,
      effectiveLowStockThreshold: 10,
      currentStockQty: 75.5,
      isActive: true,
      updatedAt: now,
    },
    {
      id: '00000000-0000-4000-8000-000000000203',
      storeId: STANDALONE_STORE_ID,
      categoryId: catBevId,
      categoryName: 'Beverages',
      sku: 'BEV-TEA-250G',
      barcode: '8901002000018',
      name: 'Tata Tea Gold 250g',
      unitType: 'pcs',
      allowDecimalQty: false,
      boxToUnitFactor: 24,
      costPricePaise: 12400,
      sellingPricePaise: 15000,
      mrpPaise: 16000,
      taxRateBps: 500,
      hsnCode: '090230',
      batchNo: null,
      expiryDate: null,
      lowStockThresholdOverride: null,
      effectiveLowStockThreshold: 12,
      currentStockQty: 30,
      isActive: true,
      updatedAt: now,
    },
    {
      id: '00000000-0000-4000-8000-000000000204',
      storeId: STANDALONE_STORE_ID,
      categoryId: catDairyId,
      categoryName: 'Dairy & Snacks',
      sku: 'DRY-BUTTER-100G',
      barcode: '8901003000015',
      name: 'Amul Butter 100g',
      unitType: 'pcs',
      allowDecimalQty: false,
      boxToUnitFactor: 20,
      costPricePaise: 5100,
      sellingPricePaise: 5800,
      mrpPaise: 6000,
      taxRateBps: 1200,
      hsnCode: '040510',
      batchNo: null,
      expiryDate: null,
      lowStockThresholdOverride: 10,
      effectiveLowStockThreshold: 10,
      currentStockQty: 8,
      isActive: true,
      updatedAt: now,
    },
  ]);

  await posDb.printers.bulkPut([
    {
      id: '00000000-0000-4000-8000-000000000301',
      storeId: STANDALONE_STORE_ID,
      name: 'System Thermal Printer (80mm)',
      connectionType: 'SYSTEM_PRINT',
      paperWidth: '80mm',
      address: null,
      port: 9100,
      autoCut: true,
      openCashDrawer: false,
      isDefault: true,
      isActive: true,
      lastTestedAt: now,
      lastStatus: 'system_print_ready',
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await posDb.receiptTemplates.bulkPut([
    {
      id: '00000000-0000-4000-8000-000000000401',
      storeId: STANDALONE_STORE_ID,
      name: 'Standard English 80mm',
      language: 'en',
      paperWidth: '80mm',
      headerTitle: 'BILLIX STANDALONE MART',
      subHeader: 'GST Retail Tax Invoice',
      showLogo: true,
      showGstin: true,
      showHsn: false,
      showTaxBreakup: true,
      showUpiQr: true,
      footerText: 'Thank you for shopping with us!',
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: '00000000-0000-4000-8000-000000000402',
      storeId: STANDALONE_STORE_ID,
      name: 'தமிழ் ரசீது 80mm',
      language: 'ta',
      paperWidth: '80mm',
      headerTitle: 'பில்லிக்ஸ் ஸ்டோர்',
      subHeader: 'சில்லறை விற்பனை வரி ரசீது',
      showLogo: true,
      showGstin: true,
      showHsn: false,
      showTaxBreakup: true,
      showUpiQr: true,
      footerText: 'வாங்கியதற்கு நன்றி! மீண்டும் வருக!',
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  return storeConfig;
}
