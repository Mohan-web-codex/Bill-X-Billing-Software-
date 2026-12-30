/** Integer monetary amount in Indian paise (1 INR = 100 paise). */
export type Paise = number;

export type UserRole = 'OWNER' | 'MANAGER' | 'CASHIER';

export type TaxMode = 'INCLUSIVE' | 'EXCLUSIVE';

export type GstSupplyType = 'INTRA_STATE' | 'INTER_STATE';

export type TerminalType = 'WEB' | 'MOBILE';

export type UnitType = 'pcs' | 'kg' | 'L' | 'm';

export type StockReason =
  | 'OPENING'
  | 'PURCHASE'
  | 'SALE'
  | 'RETURN'
  | 'VOID_REVERSAL'
  | 'ADJUSTMENT';

export type InvoiceStatus = 'COMPLETED' | 'VOIDED' | 'PARTIAL_RETURN';

/** Strictly supported tender modes: no split payments, no change calculator. */
export type PaymentMode = 'CASH' | 'QR_ONLINE';

export type ShiftStatus = 'OPEN' | 'CLOSED';

export type KhataEntryType = 'DEBIT' | 'PAYMENT';

export type BillPaperWidth = '58mm' | '80mm';

export type SupportedLanguage = 'en' | 'ta';

export type PrinterConnectionType =
  | 'USB'
  | 'WIRED_LAN'
  | 'BLUETOOTH'
  | 'WIFI'
  | 'SYSTEM_PRINT';

export interface PrinterDeviceDTO {
  id: string;
  storeId: string;
  name: string;
  connectionType: PrinterConnectionType;
  paperWidth: BillPaperWidth;
  address: string | null;
  port: number;
  autoCut: boolean;
  openCashDrawer: boolean;
  isDefault: boolean;
  isActive: boolean;
  lastTestedAt: string | null;
  lastStatus: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptTemplateDTO {
  id: string;
  storeId: string;
  name: string;
  language: SupportedLanguage;
  paperWidth: BillPaperWidth;
  headerTitle: string;
  subHeader: string;
  showLogo: boolean;
  showGstin: boolean;
  showHsn: boolean;
  showTaxBreakup: boolean;
  showUpiQr: boolean;
  footerText: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfileDTO {
  id: string;
  authUserId: string;
  email: string;
  name: string;
  role: UserRole;
  storeId: string | null;
  hasManagerPin: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SecurityAuditLogDTO {
  id: string;
  storeId: string | null;
  actorProfileId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actorProfile?: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
  } | null;
}
