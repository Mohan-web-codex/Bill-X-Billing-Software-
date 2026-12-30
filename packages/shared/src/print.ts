import { buildUpiUri } from './invoice';
import { formatINR } from './money';
import type { BillPaperWidth, PaymentMode, SupportedLanguage } from './types';

export interface ReceiptLabelSet {
  taxInvoice: string;
  billNo: string;
  date: string;
  customer: string;
  item: string;
  qty: string;
  rate: string;
  amount: string;
  hsn: string;
  subtotal: string;
  gst: string;
  cgst: string;
  sgst: string;
  discount: string;
  total: string;
  paymentMode: string;
  cash: string;
  qrOnline: string;
  scanToPay: string;
  thankYou: string;
  testPrintTitle: string;
  testPrintOk: string;
}

export const BILL_LABELS: Record<SupportedLanguage, ReceiptLabelSet> = {
  en: {
    taxInvoice: 'TAX INVOICE',
    billNo: 'Bill No',
    date: 'Date',
    customer: 'Customer',
    item: 'Item',
    qty: 'Qty',
    rate: 'Rate',
    amount: 'Amt',
    hsn: 'HSN',
    subtotal: 'Subtotal',
    gst: 'GST Tax',
    cgst: 'CGST (50%)',
    sgst: 'SGST (50%)',
    discount: 'Discount',
    total: 'GRAND TOTAL',
    paymentMode: 'Mode',
    cash: 'CASH',
    qrOnline: 'UPI QR (ONLINE)',
    scanToPay: 'Scan UPI QR to pay',
    thankYou: 'Thank you for shopping with us!',
    testPrintTitle: 'PRINTER SELF-TEST OK',
    testPrintOk: 'Thermal alignment & Tamil/English encoding ready.',
  },
  ta: {
    taxInvoice: 'வரி ரசீது',
    billNo: 'பில் எண்',
    date: 'தேதி',
    customer: 'வாடிக்கையாளர்',
    item: 'பொருள்',
    qty: 'அளவு',
    rate: 'விலை',
    amount: 'தொகை',
    hsn: 'HSN',
    subtotal: 'கூட்டுத்தொகை',
    gst: 'GST வரி',
    cgst: 'CGST (50%)',
    sgst: 'SGST (50%)',
    discount: 'தள்ளுபடி',
    total: 'மொத்த தொகை',
    paymentMode: 'கட்டணம்',
    cash: 'ரொக்கம்',
    qrOnline: 'UPI QR (ஆன்லைன்)',
    scanToPay: 'UPI QR மூலம் செலுத்தவும்',
    thankYou: 'வாங்கியதற்கு நன்றி! மீண்டும் வருக!',
    testPrintTitle: 'அச்சுப்பொறி சோதனை சரி',
    testPrintOk: 'தெர்மல் அச்சு மற்றும் தமிழ்/ஆங்கில வடிவம் தயார்.',
  },
};

export interface ReceiptFormatInput {
  store: {
    name: string;
    address: string;
    phone: string;
    gstin?: string | null;
    upiVpa?: string | null;
  };
  template: {
    language: SupportedLanguage;
    paperWidth: BillPaperWidth;
    headerTitle?: string;
    subHeader?: string;
    showGstin: boolean;
    showHsn: boolean;
    showTaxBreakup: boolean;
    showUpiQr: boolean;
    footerText?: string;
  };
  invoice: {
    invoiceNumber: string;
    createdAt: string;
    paymentMode: PaymentMode;
    subtotalPaise: number;
    taxPaise: number;
    discountPaise: number;
    totalPaise: number;
    customerName?: string | null;
    items: Array<{
      itemNameSnapshot: string;
      skuSnapshot?: string;
      hsnCode?: string;
      quantity: number | string;
      unitPricePaiseSnapshot: number;
      taxRateBpsSnapshot?: number;
      lineTotalPaise: number;
    }>;
  };
}

export interface FormattedReceiptLine {
  left: string;
  right: string;
}

export interface FormattedReceipt {
  columns: number;
  language: SupportedLanguage;
  paperWidth: BillPaperWidth;
  labels: ReceiptLabelSet;
  headerLines: string[];
  metaLines: FormattedReceiptLine[];
  itemRows: Array<{
    name: string;
    qty: string;
    rate: string;
    amount: string;
    hsn?: string;
    sku?: string;
    taxRatePct?: number;
  }>;
  summaryRows: FormattedReceiptLine[];
  totalRow: FormattedReceiptLine;
  upiUri: string | null;
  footerLine: string;
  plainTextLines: string[];
}

function padColumns(left: string, right: string, cols: number): string {
  const cleanLeft = left.trim();
  const cleanRight = right.trim();
  const maxLeft = Math.max(4, cols - cleanRight.length - 1);
  const clippedLeft =
    cleanLeft.length > maxLeft ? `${cleanLeft.slice(0, maxLeft - 1)}.` : cleanLeft;
  const gap = Math.max(1, cols - clippedLeft.length - cleanRight.length);
  return `${clippedLeft}${' '.repeat(gap)}${cleanRight}`;
}

function centerText(text: string, cols: number): string {
  const clean = text.trim();
  if (clean.length >= cols) return clean.slice(0, cols);
  const leftPad = Math.floor((cols - clean.length) / 2);
  return `${' '.repeat(leftPad)}${clean}`;
}

function formatMoneyAscii(paise: number): string {
  const abs = Math.abs(Math.round(paise));
  return `Rs.${(abs / 100).toFixed(2)}`;
}

export function formatBilingualReceipt(input: ReceiptFormatInput): FormattedReceipt {
  const language: SupportedLanguage = input.template.language === 'ta' ? 'ta' : 'en';
  const labels = BILL_LABELS[language];
  const cols = input.template.paperWidth === '58mm' ? 32 : 48;
  const divider = '-'.repeat(cols);

  const headerLines = [input.store.name.trim()];
  if (input.template.headerTitle?.trim()) {
    headerLines.push(input.template.headerTitle.trim());
  }
  if (input.template.subHeader?.trim()) {
    headerLines.push(input.template.subHeader.trim());
  }
  if (input.store.address.trim()) {
    headerLines.push(input.store.address.trim());
  }
  if (input.store.phone.trim()) {
    headerLines.push(`Ph: ${input.store.phone.trim()}`);
  }
  if (input.template.showGstin && input.store.gstin?.trim()) {
    headerLines.push(`GSTIN: ${input.store.gstin.trim()}`);
  }

  const formattedDate = new Date(input.invoice.createdAt).toLocaleString(
    language === 'ta' ? 'en-IN' : 'en-IN',
    { dateStyle: 'short', timeStyle: 'short' },
  );

  const metaLines: FormattedReceiptLine[] = [
    { left: labels.billNo, right: input.invoice.invoiceNumber },
    { left: labels.date, right: formattedDate },
    {
      left: labels.paymentMode,
      right: input.invoice.paymentMode === 'QR_ONLINE' ? labels.qrOnline : labels.cash,
    },
  ];
  if (input.invoice.customerName?.trim()) {
    metaLines.push({ left: labels.customer, right: input.invoice.customerName.trim() });
  }

  const itemRows = input.invoice.items.map((item) => ({
    name: item.itemNameSnapshot,
    qty: String(item.quantity),
    rate: formatINR(item.unitPricePaiseSnapshot),
    amount: formatINR(item.lineTotalPaise),
    hsn: item.hsnCode,
    sku: item.skuSnapshot,
    taxRatePct:
      typeof item.taxRateBpsSnapshot === 'number' ? item.taxRateBpsSnapshot / 100 : undefined,
  }));

  const halfTax = Math.round(input.invoice.taxPaise / 2);
  const remainderTax = input.invoice.taxPaise - halfTax;
  const summaryRows: FormattedReceiptLine[] = [
    { left: labels.subtotal, right: formatINR(input.invoice.subtotalPaise) },
  ];
  if (input.template.showTaxBreakup && input.invoice.taxPaise > 0) {
    summaryRows.push({ left: labels.cgst, right: formatINR(halfTax) });
    summaryRows.push({ left: labels.sgst, right: formatINR(remainderTax) });
  } else {
    summaryRows.push({ left: labels.gst, right: formatINR(input.invoice.taxPaise) });
  }
  if (input.invoice.discountPaise > 0) {
    summaryRows.push({
      left: labels.discount,
      right: `-${formatINR(input.invoice.discountPaise)}`,
    });
  }

  const totalRow: FormattedReceiptLine = {
    left: labels.total,
    right: formatINR(input.invoice.totalPaise),
  };

  let upiUri: string | null = null;
  if (input.template.showUpiQr && input.store.upiVpa?.trim() && input.invoice.totalPaise > 0) {
    try {
      upiUri = buildUpiUri({
        vpa: input.store.upiVpa.trim(),
        payeeName: input.store.name,
        amountPaise: input.invoice.totalPaise,
        invoiceNumber: input.invoice.invoiceNumber,
      });
    } catch {
      upiUri = null;
    }
  }

  const footerLine = input.template.footerText?.trim() || labels.thankYou;

  const plainTextLines: string[] = [
    ...headerLines.map((line) => centerText(line, cols)),
    divider,
    centerText(labels.taxInvoice, cols),
    ...metaLines.map((m) => padColumns(`${m.left}:`, m.right, cols)),
    divider,
    padColumns(`${labels.item} x${labels.qty}`, labels.amount, cols),
    divider,
    ...input.invoice.items.flatMap((item) => {
      const top = padColumns(
        `${item.itemNameSnapshot} x${item.quantity}`,
        formatMoneyAscii(item.lineTotalPaise),
        cols,
      );
      const subParts: string[] = [];
      subParts.push(`@${formatMoneyAscii(item.unitPricePaiseSnapshot)}`);
      if (input.template.showHsn && item.hsnCode) subParts.push(`HSN:${item.hsnCode}`);
      if (item.skuSnapshot) subParts.push(item.skuSnapshot);
      return [top, `  ${subParts.join(' | ').slice(0, cols - 2)}`];
    }),
    divider,
    padColumns(labels.subtotal, formatMoneyAscii(input.invoice.subtotalPaise), cols),
    ...(input.template.showTaxBreakup && input.invoice.taxPaise > 0
      ? [
          padColumns(labels.cgst, formatMoneyAscii(halfTax), cols),
          padColumns(labels.sgst, formatMoneyAscii(remainderTax), cols),
        ]
      : [padColumns(labels.gst, formatMoneyAscii(input.invoice.taxPaise), cols)]),
    ...(input.invoice.discountPaise > 0
      ? [padColumns(labels.discount, `-${formatMoneyAscii(input.invoice.discountPaise)}`, cols)]
      : []),
    divider,
    padColumns(labels.total, formatMoneyAscii(input.invoice.totalPaise), cols),
    divider,
    centerText(footerLine, cols),
  ];

  return {
    columns: cols,
    language,
    paperWidth: input.template.paperWidth,
    labels,
    headerLines,
    metaLines,
    itemRows,
    summaryRows,
    totalRow,
    upiUri,
    footerLine,
    plainTextLines,
  };
}

function encodeTextBytes(text: string): number[] {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(text));
  }
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    bytes.push(text.charCodeAt(i) & 0xff);
  }
  return bytes;
}

function buildEscPosQrCommands(payload: string): number[] {
  const data = encodeTextBytes(payload);
  const storeLen = data.length + 3;
  const pL = storeLen & 0xff;
  const pH = (storeLen >> 8) & 0xff;

  return [
    0x1b, 0x61, 0x01, // Center align
    // QR Model 2
    0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00,
    // Module size 5
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x05,
    // Error correction level M (49)
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31,
    // Store data
    0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30,
    ...data,
    // Print QR symbol
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30,
    0x0a,
  ];
}

/**
 * Generates binary ESC/POS thermal printer bytes for 58mm (32-col) and 80mm (48-col) printers.
 * Zero DOM or Node-only APIs so both Web (WebUSB/WebBluetooth/Backend TCP) and Phase 2 Mobile share it.
 */
export function buildEscPosReceiptBytes(
  receipt: FormattedReceipt,
  options: { autoCut?: boolean; openCashDrawer?: boolean } = {},
): Uint8Array {
  const bytes: number[] = [];
  const pushLine = (line: string) => {
    bytes.push(...encodeTextBytes(line), 0x0a);
  };

  // ESC @ (Reset printer)
  bytes.push(0x1b, 0x40);
  // UTF-8 / normal font
  bytes.push(0x1b, 0x21, 0x00);

  // Store header centered + bold title
  bytes.push(0x1b, 0x61, 0x01); // Center
  bytes.push(0x1b, 0x45, 0x01, 0x1d, 0x21, 0x11); // Bold + 2x scale
  pushLine(receipt.headerLines[0] ?? 'BILLIX POS');
  bytes.push(0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00); // Normal size

  for (const line of receipt.headerLines.slice(1)) {
    pushLine(line);
  }

  // Switch back left-aligned for tabular body lines
  bytes.push(0x1b, 0x61, 0x00);
  const bodyLines = receipt.plainTextLines.slice(receipt.headerLines.length, -1);
  for (let i = 0; i < bodyLines.length; i++) {
    const line = bodyLines[i]!;
    if (line.includes(receipt.labels.total)) {
      bytes.push(0x1b, 0x45, 0x01);
      pushLine(line);
      bytes.push(0x1b, 0x45, 0x00);
    } else {
      pushLine(line);
    }
  }

  if (receipt.upiUri) {
    bytes.push(0x1b, 0x61, 0x01);
    pushLine(receipt.labels.scanToPay);
    bytes.push(...buildEscPosQrCommands(receipt.upiUri));
  }

  bytes.push(0x1b, 0x61, 0x01);
  pushLine(receipt.footerLine);
  bytes.push(0x0a, 0x0a, 0x0a);

  if (options.openCashDrawer) {
    // ESC p m t1 t2 (kick pin 2 drawer)
    bytes.push(0x1b, 0x70, 0x00, 0x19, 0xfa);
  }

  if (options.autoCut ?? true) {
    // GS V B 0 (Feed and partial cut)
    bytes.push(0x1d, 0x56, 0x42, 0x00);
  }

  return new Uint8Array(bytes);
}

export function escPosBytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

export function base64ToEscPosBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}
