import { assertNonNegativePaise, paiseToRupeeString } from './money';
import type { Paise } from './types';

export interface InvoiceNumberInput {
  terminalCode: string;
  fiscalYearShort: string;
  sequence: number;
}

/**
 * Returns the 2-digit Indian financial year start (Apr–Mar),
 * e.g., April 2026 -> "26", January 2027 -> "26".
 */
export function getIndianFiscalYearShort(date: Date = new Date()): string {
  const month = date.getUTCMonth(); // 0 = Jan, 3 = Apr
  const year = date.getUTCFullYear();
  const fyStartYear = month >= 3 ? year : year - 1;
  return String(fyStartYear % 100).padStart(2, '0');
}

/**
 * Format terminal-prefixed invoice number, e.g. W1-26-0001 or M1-26-0001.
 */
export function formatInvoiceNumber(input: InvoiceNumberInput): string {
  const terminal = input.terminalCode.trim().toUpperCase();
  if (!/^[A-Z][0-9]{1,3}$/.test(terminal)) {
    throw new RangeError(`Invalid terminalCode "${input.terminalCode}". Expected pattern like W1 or M1.`);
  }

  const fy = input.fiscalYearShort.trim();
  if (!/^\d{2}$/.test(fy)) {
    throw new RangeError(`Invalid fiscalYearShort "${input.fiscalYearShort}". Expected 2 digits like "26".`);
  }

  if (!Number.isSafeInteger(input.sequence) || input.sequence < 1) {
    throw new RangeError(`Invoice sequence must be a positive integer, received: ${input.sequence}`);
  }

  const seqPadded = String(input.sequence).padStart(4, '0');
  return `${terminal}-${fy}-${seqPadded}`;
}

export interface UpiUriInput {
  vpa: string;
  payeeName: string;
  amountPaise: Paise;
  transactionNote?: string;
  invoiceNumber?: string;
}

/**
 * Build a standard NPCI UPI payment intent URI:
 * upi://pay?pa=<vpa>&pn=<name>&am=<amount>&cu=INR&tn=<note>
 */
export function buildUpiUri(input: UpiUriInput): string {
  const vpa = input.vpa.trim();
  if (!vpa || !/^[\w.\-_]{2,}@[a-zA-Z0-9.\-_]{2,}$/.test(vpa)) {
    throw new RangeError(`Invalid UPI VPA: "${input.vpa}"`);
  }

  const payeeName = input.payeeName.trim();
  if (!payeeName) {
    throw new RangeError('payeeName is required for UPI URI');
  }

  assertNonNegativePaise(input.amountPaise, 'amountPaise');
  if (input.amountPaise <= 0) {
    throw new RangeError('amountPaise must be greater than 0 for UPI payment');
  }

  const amountStr = paiseToRupeeString(input.amountPaise);
  const note =
    input.transactionNote?.trim() ||
    (input.invoiceNumber ? `Bill ${input.invoiceNumber}` : 'Billix POS Payment');

  const params = new URLSearchParams({
    pa: vpa,
    pn: payeeName,
    am: amountStr,
    cu: 'INR',
    tn: note,
  });

  return `upi://pay?${params.toString()}`;
}
