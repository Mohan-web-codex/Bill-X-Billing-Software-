'use client';

import type {
  BillPaperWidth,
  PaymentMode,
  PrinterConnectionType,
  PrinterDeviceDTO,
  ReceiptTemplateDTO,
  SecurityAuditLogDTO,
  SupportedLanguage,
  TaxMode,
  UnitType,
  UserProfileDTO,
} from '@billix/shared';
import { getAccessToken, setAuthTokens } from './auth';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

export interface ApiValidationIssue {
  path: string;
  message: string;
  code?: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  fieldErrors: Record<string, string>;
  issues: ApiValidationIssue[];

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
    fieldErrors: Record<string, string> = {},
    issues: ApiValidationIssue[] = [],
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.fieldErrors = fieldErrors;
    this.issues = issues;
  }
}

function parseApiErrorPayload(
  status: number,
  errBody: Record<string, unknown>,
): ApiError {
  const rawFieldErrors = errBody.fieldErrors;
  const fieldErrors: Record<string, string> = {};

  if (rawFieldErrors && typeof rawFieldErrors === 'object' && !Array.isArray(rawFieldErrors)) {
    for (const [k, v] of Object.entries(rawFieldErrors as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        fieldErrors[k] = v;
      } else if (Array.isArray(v) && typeof v[0] === 'string') {
        fieldErrors[k] = v[0];
      }
    }
  } else if (
    errBody.details &&
    typeof errBody.details === 'object' &&
    'fieldErrors' in (errBody.details as Record<string, unknown>)
  ) {
    const nested = (errBody.details as { fieldErrors?: Record<string, unknown> }).fieldErrors;
    if (nested && typeof nested === 'object') {
      for (const [k, v] of Object.entries(nested)) {
        if (Array.isArray(v) && typeof v[0] === 'string') {
          fieldErrors[k] = v[0];
        } else if (typeof v === 'string') {
          fieldErrors[k] = v;
        }
      }
    }
  }

  const rawIssues = Array.isArray(errBody.issues) ? errBody.issues : [];
  const issues: ApiValidationIssue[] = rawIssues
    .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object'))
    .map((i) => ({
      path: typeof i.path === 'string' ? i.path : '_root',
      message: typeof i.message === 'string' ? i.message : 'Invalid value',
      code: typeof i.code === 'string' ? i.code : undefined,
    }));

  const code =
    typeof errBody.code === 'string'
      ? errBody.code
      : typeof errBody.error === 'string'
        ? errBody.error
        : 'REQUEST_FAILED';

  const message =
    typeof errBody.message === 'string' && errBody.message.trim()
      ? errBody.message
      : typeof errBody.error === 'string' && errBody.error.trim()
        ? errBody.error
        : `HTTP ${status}`;

  return new ApiError(status, code, message, errBody.details, fieldErrors, issues);
}

let refreshPromise: Promise<string | null> | null = null;

async function attemptTokenRefresh(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { accessToken?: string };
        if (data.accessToken) {
          setAuthTokens(data.accessToken);
          return data.accessToken;
        }
        return null;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean; retryOn401?: boolean } = {},
): Promise<T> {
  const { skipAuth = false, retryOn401 = true, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (!headers.has('Content-Type') && rest.body && !(rest.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (!skipAuth) {
    const token = getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && retryOn401 && !skipAuth) {
    const newToken = await attemptTokenRefresh();
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`);
      const retryRes = await fetch(`${API_BASE}${path}`, {
        ...rest,
        headers,
        credentials: 'include',
      });
      if (retryRes.ok) {
        return (await retryRes.json()) as T;
      }
      const errBody = (await retryRes.json().catch(() => ({}))) as Record<string, unknown>;
      if (retryRes.status === 401 && typeof window !== 'undefined' && getAccessToken()) {
        window.dispatchEvent(new CustomEvent('billix:session-expired'));
      }
      throw parseApiErrorPayload(retryRes.status, errBody);
    }
    if (typeof window !== 'undefined' && getAccessToken()) {
      window.dispatchEvent(new CustomEvent('billix:session-expired'));
    }
  }

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw parseApiErrorPayload(res.status, errBody);
  }

  return (await res.json()) as T;
}

export interface StoreDTO {
  id: string;
  ownerId: string;
  name: string;
  address: string;
  phone: string;
  gstin: string | null;
  upiVpa: string;
  logoUrl: string | null;
  currency: string;
  taxMode: TaxMode;
  defaultTerminalPrefix: string;
  onboardingCompleted: boolean;
}

export interface StoreSettingsDTO {
  storeId: string;
  billPaperWidth: BillPaperWidth;
  billHeaderText: string;
  billFooterText: string;
  showLogo: boolean;
  showGstin: boolean;
  showSku: boolean;
  appLanguage: SupportedLanguage;
  billLanguage: SupportedLanguage;
  syncEnabled: boolean;
  updatedAt: string;
}

export interface TerminalDTO {
  id: string;
  storeId: string;
  code: string;
  type: 'WEB' | 'MOBILE';
  lastSyncedAt: string | null;
}

export interface AuthMeResponse {
  user: UserProfileDTO;
  store: (StoreDTO & { settings: StoreSettingsDTO | null; terminals: TerminalDTO[] }) | null;
  terminal: TerminalDTO | null;
}

export const authApi = {
  me: () => apiFetch<AuthMeResponse>('/api/auth/me'),
  signup: (body: { email: string; password: string; name: string }) =>
    apiFetch<{ accessToken: string | null; user: UserProfileDTO; recoveryCodes: string[] }>(
      '/api/auth/signup',
      { method: 'POST', body: JSON.stringify(body), skipAuth: true },
    ),
  login: (body: { email: string; password: string }) =>
    apiFetch<{
      accessToken: string | null;
      user: UserProfileDTO;
      store: StoreDTO | null;
      terminal: TerminalDTO | null;
    }>('/api/auth/login', { method: 'POST', body: JSON.stringify(body), skipAuth: true }),
  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  forgotPassword: (email: string) =>
    apiFetch<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
      skipAuth: true,
    }),
  resetPassword: (body: { token: string; newPassword: string }) =>
    apiFetch<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuth: true,
    }),
  recoverWithCode: (body: { email: string; code: string }) =>
    apiFetch<{ recovered: boolean; message: string }>('/api/auth/recover-with-code', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuth: true,
    }),
  googleOAuthUrl: (redirectTo: string) =>
    apiFetch<{ enabled: boolean; url: string | null }>(
      `/api/auth/oauth/google?redirectTo=${encodeURIComponent(redirectTo)}`,
      { skipAuth: true },
    ),
  verifyPin: (pin: string) =>
    apiFetch<{ verified: boolean }>('/api/auth/verify-pin', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    }),
  setPin: (pin: string) =>
    apiFetch<{ ok: boolean; user: UserProfileDTO }>('/api/auth/set-pin', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    }),
  regenerateRecoveryCodes: () =>
    apiFetch<{ recoveryCodes: string[] }>('/api/auth/recovery-codes/regenerate', {
      method: 'POST',
    }),
};

export const storeApi = {
  onboarding: (body: {
    name: string;
    address: string;
    phone: string;
    upiVpa: string;
    gstin?: string | null;
    taxMode?: TaxMode;
  }) =>
    apiFetch<{ store: StoreDTO; terminal: TerminalDTO; settings: StoreSettingsDTO }>(
      '/api/store/onboarding',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  get: () =>
    apiFetch<{ store: StoreDTO; terminals: TerminalDTO[]; settings: StoreSettingsDTO | null }>(
      '/api/store',
    ),
  update: (body: Partial<StoreDTO>) =>
    apiFetch<{ store: StoreDTO }>('/api/store', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
};

export const settingsApi = {
  get: () => apiFetch<{ settings: StoreSettingsDTO }>('/api/settings'),
  update: (body: Partial<StoreSettingsDTO>) =>
    apiFetch<{ settings: StoreSettingsDTO }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  exportBackup: () => apiFetch<Record<string, unknown>>('/api/settings/backup/export'),
  importBackup: (payload: Record<string, unknown>) =>
    apiFetch<{ ok: boolean; restored: Record<string, number> }>('/api/settings/backup/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listAuditLogs: () =>
    apiFetch<{ logs: SecurityAuditLogDTO[] }>('/api/settings/audit-logs'),
};

export const storageApi = {
  presignUpload: (body: {
    folder: 'logos' | 'products' | 'backups';
    contentType: string;
    sizeBytes: number;
    filename?: string;
  }) =>
    apiFetch<{ key: string; uploadUrl: string; expiresInSeconds: number }>(
      '/api/storage/presign-upload',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  presignDownload: (key: string) =>
    apiFetch<{ key: string; downloadUrl: string; expiresInSeconds: number }>(
      `/api/storage/presign-download?key=${encodeURIComponent(key)}`,
    ),
};

export const staffApi = {
  list: () => apiFetch<{ staff: UserProfileDTO[] }>('/api/staff'),
  create: (body: {
    email: string;
    name: string;
    role: 'MANAGER' | 'CASHIER';
    managerPin?: string;
  }) => apiFetch<{ staff: UserProfileDTO }>('/api/staff', { method: 'POST', body: JSON.stringify(body) }),
  update: (id: string, body: { name?: string; role?: 'MANAGER' | 'CASHIER'; managerPin?: string | null }) =>
    apiFetch<{ staff: UserProfileDTO }>(`/api/staff/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
};

export interface AnalyticsOverviewResponse {
  period: { label: string; from: string; to: string };
  kpis: {
    totalSalesPaise: number;
    grossProfitPaise: number;
    grossMarginPct: number;
    totalOrders: number;
    averageOrderValuePaise: number;
    lowStockCount: number;
    salesGrowthPct: number | null;
  };
  paymentSplit: {
    cashPaise: number;
    qrPaise: number;
    cashCount: number;
    qrCount: number;
  };
  salesTrend: Array<{
    date: string;
    label: string;
    salesPaise: number;
    profitPaise: number;
    orders: number;
  }>;
  mostPurchased: Array<{
    productId: string;
    name: string;
    sku: string;
    qtySold: number;
    revenuePaise: number;
    profitPaise: number;
  }>;
  peakHours: Array<{
    hour: number;
    label: string;
    orders: number;
    salesPaise: number;
  }>;
  lowStockItems: Array<{
    productId: string;
    name: string;
    sku: string;
    categoryName: string;
    currentStockQty: number;
    threshold: number;
  }>;
  deadStock: Array<{
    productId: string;
    name: string;
    sku: string;
    categoryName: string;
    currentStockQty: number;
    stockValuePaise: number;
  }>;
  recentInvoices: Array<{
    id: string;
    invoiceNumber: string;
    paymentMode: PaymentMode;
    status: string;
    totalPaise: number;
    customerName: string;
    terminalCode: string;
    itemCount: number;
    createdAt: string;
  }>;
}

export const analyticsApi = {
  overview: (params: { month?: string; from?: string; to?: string }) => {
    const search = new URLSearchParams();
    if (params.month) search.set('month', params.month);
    if (params.from) search.set('from', params.from);
    if (params.to) search.set('to', params.to);
    return apiFetch<AnalyticsOverviewResponse>(`/api/analytics/overview?${search.toString()}`);
  },
};

export const inventoryApi = {
  categories: () =>
    apiFetch<{
      categories: Array<{
        id: string;
        storeId: string;
        name: string;
        lowStockThreshold: number | null;
        productCount: number;
      }>;
    }>('/api/categories'),
  createCategory: (body: { storeId: string; name: string; lowStockThreshold?: number | null }) =>
    apiFetch<{ category: { id: string; name: string; lowStockThreshold: number | null } }>(
      '/api/categories',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  updateCategory: (id: string, body: { name?: string; lowStockThreshold?: number | null }) =>
    apiFetch('/api/categories/' + id, { method: 'PATCH', body: JSON.stringify(body) }),
  products: (params: { search?: string; categoryId?: string; lowStockOnly?: boolean; limit?: number } = {}) => {
    const search = new URLSearchParams();
    if (params.search) search.set('search', params.search);
    if (params.categoryId) search.set('categoryId', params.categoryId);
    if (params.lowStockOnly) search.set('lowStockOnly', 'true');
    search.set('limit', String(params.limit ?? 200));
    return apiFetch<{ products: Array<Record<string, unknown>> }>(`/api/products?${search.toString()}`);
  },
  createProduct: (body: {
    storeId: string;
    categoryId: string;
    sku: string;
    barcode?: string | null;
    name: string;
    unitType: UnitType;
    allowDecimalQty: boolean;
    boxToUnitFactor?: number | null;
    costPricePaise: number;
    sellingPricePaise: number;
    mrpPaise: number;
    taxRateBps: number;
    hsnCode: string;
    batchNo?: string | null;
    expiryDate?: string | null;
    lowStockThresholdOverride?: number | null;
    openingStockQty?: number;
  }) => apiFetch('/api/products', { method: 'POST', body: JSON.stringify(body) }),
  updateProduct: (id: string, body: Record<string, unknown>) =>
    apiFetch(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  addLedgerEntry: (body: {
    storeId: string;
    productId: string;
    deltaQty: number | string;
    reason: 'PURCHASE' | 'ADJUSTMENT' | 'OPENING';
    note: string;
    managerPin?: string;
  }) => apiFetch('/api/inventory/ledger', { method: 'POST', body: JSON.stringify(body) }),
  getLedger: (productId: string) =>
    apiFetch<{
      product: { id: string; name: string; sku: string; unitType: string };
      currentStockQty: number;
      entries: Array<{
        id: string;
        deltaQty: number;
        reason: string;
        note: string;
        createdAt: string;
        creator: { name: string; role: string };
        refInvoice: { invoiceNumber: string } | null;
      }>;
    }>(`/api/inventory/ledger/${productId}`),
  importCsv: (csvText: string) =>
    apiFetch<{ ok: boolean; importedCount: number }>('/api/inventory/import-csv', {
      method: 'POST',
      body: JSON.stringify({ csvText }),
    }),
  exportCsvUrl: () => `${API_BASE}/api/inventory/export-csv`,
  barcodeSticker: (productId: string) =>
    apiFetch<{
      sticker: {
        productId: string;
        storeName: string;
        name: string;
        sku: string;
        code: string;
        format: string;
        priceFormatted: string;
        mrpFormatted: string;
        unitType: string;
      };
    }>(`/api/inventory/barcode/${productId}`),
};

export const billingApi = {
  createInvoice: (body: {
    storeId: string;
    terminalId: string;
    idempotencyKey: string;
    paymentMode: PaymentMode;
    customerId?: string | null;
    cartDiscountPaise?: number;
    items: Array<{ productId: string; quantity: string | number; lineDiscountPaise?: number }>;
  }) =>
    apiFetch<{
      duplicate: boolean;
      upiUri: string | null;
      invoice: Record<string, unknown>;
    }>('/api/invoices', { method: 'POST', body: JSON.stringify(body) }),
  listInvoices: (params: Record<string, string | number | undefined> = {}) => {
    const search = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') search.set(k, String(v));
    }
    return apiFetch<{
      invoices: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/api/invoices?${search.toString()}`);
  },
  getInvoice: (id: string) =>
    apiFetch<{ invoice: Record<string, unknown>; upiUri: string | null }>(`/api/invoices/${id}`),
  voidInvoice: (id: string, body: { reason: string; managerPin: string }) =>
    apiFetch(`/api/invoices/${id}/void`, { method: 'POST', body: JSON.stringify(body) }),
  returnInvoice: (
    id: string,
    body: {
      reason: string;
      refundAmountPaise: number;
      managerPin: string;
      items?: Array<{ productId: string; quantity: string }>;
    },
  ) => apiFetch(`/api/invoices/${id}/return`, { method: 'POST', body: JSON.stringify(body) }),
  listHeldCarts: () => apiFetch<{ heldCarts: Array<Record<string, unknown>> }>('/api/held-carts'),
  saveHeldCart: (body: {
    id?: string;
    storeId: string;
    terminalId: string;
    label: string;
    items: Array<Record<string, unknown>>;
  }) => apiFetch('/api/held-carts', { method: 'POST', body: JSON.stringify(body) }),
  deleteHeldCart: (id: string) => apiFetch(`/api/held-carts/${id}`, { method: 'DELETE' }),
};

export const opsApi = {
  currentShift: () =>
    apiFetch<{
      currentShift: Record<string, unknown> | null;
      history: Array<Record<string, unknown>>;
    }>('/api/shifts/current'),
  openShift: (body: { storeId: string; terminalId: string; openingCashPaise: number }) =>
    apiFetch('/api/shifts/open', { method: 'POST', body: JSON.stringify(body) }),
  addPettyCash: (body: { shiftId: string; amountPaise: number; note: string }) =>
    apiFetch('/api/shifts/petty-cash', { method: 'POST', body: JSON.stringify(body) }),
  closeShift: (body: { shiftId?: string; countedCashPaise: number }) =>
    apiFetch<{ zReport: Record<string, unknown> }>('/api/shifts/close', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listCustomers: (search = '') =>
    apiFetch<{ customers: Array<Record<string, unknown>> }>(
      `/api/customers?search=${encodeURIComponent(search)}`,
    ),
  createCustomer: (body: { storeId: string; name: string; phone: string }) =>
    apiFetch('/api/customers', { method: 'POST', body: JSON.stringify(body) }),
  addKhataEntry: (
    customerId: string,
    body: { amountPaise: number; type: 'DEBIT' | 'PAYMENT'; note: string },
  ) => apiFetch(`/api/customers/${customerId}/khata`, { method: 'POST', body: JSON.stringify(body) }),
  getCustomerKhata: (customerId: string) =>
    apiFetch<{
      customer: Record<string, unknown>;
      entries: Array<{
        id: string;
        amountPaise: number;
        type: 'DEBIT' | 'PAYMENT';
        note: string;
        createdAt: string;
      }>;
    }>(`/api/customers/${customerId}/khata`),
};

export const syncApi = {
  pull: (since?: string) =>
    apiFetch<{
      serverTime: string;
      store: StoreDTO;
      settings: StoreSettingsDTO | null;
      printers?: PrinterDeviceDTO[];
      receiptTemplates?: ReceiptTemplateDTO[];
      categories: Array<Record<string, unknown>>;
      products: Array<Record<string, unknown>>;
      customers: Array<Record<string, unknown>>;
      heldCarts: Array<Record<string, unknown>>;
      invoices: Array<Record<string, unknown>>;
    }>(`/api/sync/pull${since ? `?since=${encodeURIComponent(since)}` : ''}`),
  push: (body: { terminalId: string; invoices: unknown[]; heldCarts: unknown[] }) =>
    apiFetch<{
      serverTime: string;
      invoices: Array<{ idempotencyKey: string; status: string; invoiceNumber?: string; error?: string }>;
      syncedHeldCarts: number;
    }>('/api/sync/push', { method: 'POST', body: JSON.stringify(body) }),
};

export const printersApi = {
  list: () => apiFetch<{ printers: PrinterDeviceDTO[] }>('/api/printers'),
  create: (body: {
    name: string;
    connectionType: PrinterConnectionType;
    paperWidth: BillPaperWidth;
    address?: string;
    port?: number;
    autoCut?: boolean;
    openCashDrawer?: boolean;
    isDefault?: boolean;
    isActive?: boolean;
  }) =>
    apiFetch<{ printer: PrinterDeviceDTO }>('/api/printers', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (id: string, body: Partial<PrinterDeviceDTO>) =>
    apiFetch<{ printer: PrinterDeviceDTO }>(`/api/printers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  delete: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/printers/${id}`, { method: 'DELETE' }),
  setDefault: (id: string) =>
    apiFetch<{ printer: PrinterDeviceDTO }>(`/api/printers/${id}/set-default`, {
      method: 'POST',
    }),
  test: (id: string, body?: { templateId?: string; language?: SupportedLanguage }) =>
    apiFetch<{
      dispatched: boolean;
      mode: 'tcp_raw' | 'client_transport' | 'system_print' | 'system_fallback';
      fallbackRequired: boolean;
      latencyMs: number;
      reason: string | null;
      printer: PrinterDeviceDTO;
      escPosBase64: string;
    }>(`/api/printers/${id}/test`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
  print: (
    id: string,
    body: {
      templateId?: string;
      language?: SupportedLanguage;
      escPosBase64?: string;
      invoice?: Record<string, unknown>;
    },
  ) =>
    apiFetch<{
      dispatched: boolean;
      mode: 'tcp_raw' | 'client_transport' | 'system_print' | 'system_fallback';
      fallbackRequired: boolean;
      latencyMs: number;
      reason: string | null;
      printer: PrinterDeviceDTO;
      escPosBase64: string;
    }>(`/api/printers/${id}/print`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};

export const templatesApi = {
  list: () => apiFetch<{ templates: ReceiptTemplateDTO[] }>('/api/receipt-templates'),
  create: (body: {
    name: string;
    language: SupportedLanguage;
    paperWidth: BillPaperWidth;
    headerTitle?: string;
    subHeader?: string;
    showLogo?: boolean;
    showGstin?: boolean;
    showHsn?: boolean;
    showTaxBreakup?: boolean;
    showUpiQr?: boolean;
    footerText?: string;
    isDefault?: boolean;
  }) =>
    apiFetch<{ template: ReceiptTemplateDTO }>('/api/receipt-templates', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (id: string, body: Partial<ReceiptTemplateDTO>) =>
    apiFetch<{ template: ReceiptTemplateDTO }>(`/api/receipt-templates/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  delete: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/receipt-templates/${id}`, { method: 'DELETE' }),
  setDefault: (id: string) =>
    apiFetch<{ template: ReceiptTemplateDTO }>(`/api/receipt-templates/${id}/set-default`, {
      method: 'POST',
    }),
};
