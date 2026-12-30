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

export type SupportedLanguage = 'en' | 'ta' | 'hi';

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
