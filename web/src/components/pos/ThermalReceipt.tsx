'use client';

import React from 'react';
import {
  BILL_LABELS,
  formatBilingualReceipt,
  formatINR,
  type BillPaperWidth,
  type FormattedReceipt,
  type PaymentMode,
  type SupportedLanguage,
} from '@billix/shared';
import type { StoreDTO, StoreSettingsDTO } from '@/lib/api';

export interface PrintableInvoiceData {
  invoiceNumber: string;
  createdAt: string;
  paymentMode: PaymentMode;
  status?: string;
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
}

export function ThermalReceiptPreview({
  invoice,
  store,
  settings,
  language,
  subHeader,
  showHsn = false,
  showTaxBreakup = true,
  tBill,
}: {
  invoice: PrintableInvoiceData;
  store: Pick<StoreDTO, 'name' | 'address' | 'phone' | 'gstin' | 'logoUrl'> & { upiVpa?: string };
  settings: Pick<
    StoreSettingsDTO,
    'billPaperWidth' | 'billHeaderText' | 'billFooterText' | 'showLogo' | 'showGstin' | 'showSku'
  >;
  language?: SupportedLanguage;
  subHeader?: string;
  showHsn?: boolean;
  showTaxBreakup?: boolean;
  tBill: (key: string) => string;
}) {
  const widthClass =
    settings.billPaperWidth === '58mm'
      ? 'max-w-[235px] thermal-receipt-58'
      : 'max-w-[315px] thermal-receipt-80';
  const labels = language ? BILL_LABELS[language] : null;
  const label = (key: keyof typeof BILL_LABELS.en, fallbackKey: string) =>
    labels ? labels[key] : tBill(fallbackKey);

  const halfTax = Math.round(invoice.taxPaise / 2);
  const remainderTax = invoice.taxPaise - halfTax;

  return (
    <div
      className={`mx-auto w-full ${widthClass} rounded-xl border border-dashed border-slate-300 bg-white p-4 font-mono text-[11px] leading-relaxed text-slate-900 shadow-sm tabular-nums`}
    >
      <div className="space-y-0.5 border-b border-dashed border-slate-300 pb-2.5 text-center">
        {settings.showLogo && store.logoUrl && (
          <img
            src={store.logoUrl}
            alt={store.name}
            className="mx-auto mb-1 h-10 w-10 rounded object-contain"
          />
        )}
        <p className="text-sm font-bold tracking-tight">{store.name}</p>
        {settings.billHeaderText && (
          <p className="text-[10px] font-semibold uppercase text-slate-600">
            {settings.billHeaderText}
          </p>
        )}
        {subHeader && (
          <p className="text-[10px] font-medium text-slate-500">{subHeader}</p>
        )}
        <p className="text-[10px] text-slate-600">{store.address}</p>
        <p className="text-[10px] text-slate-600">Ph: {store.phone}</p>
        {settings.showGstin && store.gstin && (
          <p className="text-[10px] font-semibold">GSTIN: {store.gstin}</p>
        )}
      </div>

      <div className="my-2 space-y-0.5 border-b border-dashed border-slate-300 pb-2 text-[10px]">
        <p className="text-center font-bold">{label('taxInvoice', 'receipt.taxInvoice')}</p>
        <div className="flex justify-between">
          <span>{label('billNo', 'receipt.billNo')}:</span>
          <span className="font-bold">{invoice.invoiceNumber}</span>
        </div>
        <div className="flex justify-between">
          <span>{label('date', 'receipt.date')}:</span>
          <span>{new Date(invoice.createdAt).toLocaleString('en-IN')}</span>
        </div>
        <div className="flex justify-between">
          <span>{label('paymentMode', 'receipt.paymentMode')}:</span>
          <span className="font-bold">
            {labels
              ? invoice.paymentMode === 'QR_ONLINE'
                ? labels.qrOnline
                : labels.cash
              : invoice.paymentMode}
          </span>
        </div>
        {invoice.customerName && (
          <div className="flex justify-between">
            <span>{label('customer', 'receipt.customer')}:</span>
            <span>{invoice.customerName}</span>
          </div>
        )}
      </div>

      <div className="border-b border-dashed border-slate-300 pb-2">
        <div className="grid grid-cols-12 border-b border-slate-200 pb-1 text-[10px] font-bold">
          <span className="col-span-6">{label('item', 'receipt.item')}</span>
          <span className="col-span-2 text-right">{label('qty', 'receipt.qty')}</span>
          <span className="col-span-4 text-right">{label('amount', 'receipt.amount')}</span>
        </div>
        <div className="mt-1 space-y-1">
          {invoice.items.map((item, idx) => (
            <div key={`${item.itemNameSnapshot}-${idx}`}>
              <div className="grid grid-cols-12 text-[10px]">
                <span className="col-span-6 truncate font-medium">{item.itemNameSnapshot}</span>
                <span className="col-span-2 text-right">{item.quantity}</span>
                <span className="col-span-4 text-right">{formatINR(item.lineTotalPaise)}</span>
              </div>
              {((settings.showSku && item.skuSnapshot) || (showHsn && item.hsnCode)) && (
                <p className="text-[9px] text-slate-500">
                  {settings.showSku && item.skuSnapshot ? `SKU: ${item.skuSnapshot}` : ''}
                  {settings.showSku && item.skuSnapshot && showHsn && item.hsnCode ? ' • ' : ''}
                  {showHsn && item.hsnCode ? `HSN: ${item.hsnCode}` : ''}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-2 space-y-0.5 text-[10px]">
        <div className="flex justify-between">
          <span>{label('subtotal', 'receipt.subtotal')}</span>
          <span>{formatINR(invoice.subtotalPaise)}</span>
        </div>
        {showTaxBreakup && invoice.taxPaise > 0 ? (
          <>
            <div className="flex justify-between text-slate-600">
              <span>{label('cgst', 'receipt.gst')}</span>
              <span>{formatINR(halfTax)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>{label('sgst', 'receipt.gst')}</span>
              <span>{formatINR(remainderTax)}</span>
            </div>
          </>
        ) : (
          <div className="flex justify-between">
            <span>{label('gst', 'receipt.gst')}</span>
            <span>{formatINR(invoice.taxPaise)}</span>
          </div>
        )}
        {invoice.discountPaise > 0 && (
          <div className="flex justify-between">
            <span>{label('discount', 'receipt.discount')}</span>
            <span>-{formatINR(invoice.discountPaise)}</span>
          </div>
        )}
        <div className="mt-1 flex justify-between border-t border-dashed border-slate-300 pt-1 text-xs font-bold">
          <span>{label('total', 'receipt.total')}</span>
          <span>{formatINR(invoice.totalPaise)}</span>
        </div>
      </div>

      <p className="mt-3 border-t border-dashed border-slate-300 pt-2 text-center text-[10px] text-slate-600">
        {settings.billFooterText || label('thankYou', 'receipt.thankYou')}
      </p>
    </div>
  );
}

export function printFormattedReceipt(receipt: FormattedReceipt) {
  if (typeof window === 'undefined') return;
  const mmWidth = receipt.paperWidth === '58mm' ? '58mm' : '80mm';
  const fontSize = receipt.paperWidth === '58mm' ? '10px' : '11px';

  const rowsHtml = receipt.itemRows
    .map(
      (it) => `
      <tr>
        <td style="padding-right:4px">${escapeHtml(it.name)}${
          it.hsn || it.sku
            ? `<br/><small style="color:#555">${[it.hsn ? `HSN:${escapeHtml(it.hsn)}` : '', it.sku ? escapeHtml(it.sku) : ''].filter(Boolean).join(' • ')}</small>`
            : ''
        }</td>
        <td style="text-align:right;font-variant-numeric:tabular-nums">${escapeHtml(it.qty)}</td>
        <td style="text-align:right;font-variant-numeric:tabular-nums">${escapeHtml(it.amount)}</td>
      </tr>`,
    )
    .join('');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Receipt</title>
  <style>
    @page { size: ${mmWidth} auto; margin: 2mm; }
    @media print {
      html, body { width: ${mmWidth}; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
    body { font-family: ui-monospace, "Noto Sans Tamil", "Latha", SFMono-Regular, Menlo, monospace; width: ${mmWidth}; margin: 0 auto; padding: 6px; font-size: ${fontSize}; color: #000; font-variant-numeric: tabular-nums; }
    .center { text-align: center; }
    .line { border-top: 1px dashed #333; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; font-size: ${receipt.paperWidth === '58mm' ? '9.5px' : '10.5px'}; }
    th, td { padding: 2px 0; vertical-align: top; }
    .row { display: flex; justify-content: space-between; margin: 2px 0; }
    .tot { font-weight: bold; font-size: ${receipt.paperWidth === '58mm' ? '12px' : '13px'}; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="center">
    ${receipt.headerLines
      .map((line, i) =>
        i === 0
          ? `<div style="font-size:${receipt.paperWidth === '58mm' ? '13px' : '14px'};font-weight:bold">${escapeHtml(line)}</div>`
          : `<div style="font-size:9.5px">${escapeHtml(line)}</div>`,
      )
      .join('')}
  </div>
  <div class="line"></div>
  <div class="center" style="font-weight:bold">${escapeHtml(receipt.labels.taxInvoice)}</div>
  ${receipt.metaLines
    .map((m) => `<div class="row"><span>${escapeHtml(m.left)}:</span><b>${escapeHtml(m.right)}</b></div>`)
    .join('')}
  <div class="line"></div>
  <table>
    <thead>
      <tr>
        <th style="text-align:left">${escapeHtml(receipt.labels.item)}</th>
        <th style="text-align:right">${escapeHtml(receipt.labels.qty)}</th>
        <th style="text-align:right">${escapeHtml(receipt.labels.amount)}</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="line"></div>
  ${receipt.summaryRows
    .map((s) => `<div class="row"><span>${escapeHtml(s.left)}</span><span>${escapeHtml(s.right)}</span></div>`)
    .join('')}
  <div class="line"></div>
  <div class="tot"><span>${escapeHtml(receipt.totalRow.left)}</span><span>${escapeHtml(receipt.totalRow.right)}</span></div>
  <div class="line"></div>
  <div class="center" style="font-size:9.5px">${escapeHtml(receipt.footerLine)}</div>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=420,height=640');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 200);
}

export function printThermalReceipt(params: {
  invoice: PrintableInvoiceData;
  store: Pick<StoreDTO, 'name' | 'address' | 'phone' | 'gstin'> & { upiVpa?: string };
  paperWidth: BillPaperWidth;
  headerText: string;
  subHeader?: string;
  footerText: string;
  showGstin: boolean;
  showSku: boolean;
  showHsn?: boolean;
  showTaxBreakup?: boolean;
  language?: SupportedLanguage;
  tBill: (key: string) => string;
}) {
  const formatted = formatBilingualReceipt({
    store: params.store,
    template: {
      language: params.language ?? 'en',
      paperWidth: params.paperWidth,
      headerTitle: params.headerText,
      subHeader: params.subHeader ?? '',
      showGstin: params.showGstin,
      showHsn: params.showHsn ?? false,
      showTaxBreakup: params.showTaxBreakup ?? false,
      showUpiQr: false,
      footerText: params.footerText,
    },
    invoice: params.invoice,
  });
  printFormattedReceipt(formatted);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function downloadInvoicePdf(
  invoice: PrintableInvoiceData,
  store: Pick<StoreDTO, 'name' | 'address' | 'phone' | 'gstin'>,
) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFontSize(16);
  doc.text(store.name, 14, 18);
  doc.setFontSize(9.5);
  doc.text(store.address, 14, 24);
  doc.text(`Ph: ${store.phone}${store.gstin ? ` • GSTIN: ${store.gstin}` : ''}`, 14, 29);

  doc.setFontSize(12);
  doc.text(`Tax Invoice: ${invoice.invoiceNumber}`, 14, 40);
  doc.setFontSize(9.5);
  doc.text(
    `Date: ${new Date(invoice.createdAt).toLocaleString('en-IN')} • Mode: ${invoice.paymentMode}`,
    14,
    46,
  );

  autoTable(doc, {
    startY: 52,
    head: [['Item', 'Qty', 'Rate', 'Amount']],
    body: invoice.items.map((it) => [
      it.itemNameSnapshot,
      String(it.quantity),
      `Rs. ${formatINR(it.unitPricePaiseSnapshot, { symbol: false })}`,
      `Rs. ${formatINR(it.lineTotalPaise, { symbol: false })}`,
    ]),
    headStyles: { fillColor: [34, 32, 38] },
  });

  const endY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 110;
  doc.setFontSize(10);
  doc.text(`Subtotal: Rs. ${formatINR(invoice.subtotalPaise, { symbol: false })}`, 140, endY + 10);
  doc.text(`GST Tax: Rs. ${formatINR(invoice.taxPaise, { symbol: false })}`, 140, endY + 16);
  if (invoice.discountPaise > 0) {
    doc.text(`Discount: -Rs. ${formatINR(invoice.discountPaise, { symbol: false })}`, 140, endY + 22);
  }
  doc.setFontSize(12);
  doc.text(`Total: Rs. ${formatINR(invoice.totalPaise, { symbol: false })}`, 140, endY + 30);

  doc.save(`${invoice.invoiceNumber}.pdf`);
}

export function buildWhatsAppShareUrl(
  invoice: PrintableInvoiceData,
  store: Pick<StoreDTO, 'name'>,
): string {
  const modeLabel = invoice.paymentMode === 'QR_ONLINE' ? 'UPI QR (Online)' : 'Cash';
  const lines = [
    `*${store.name}* — Invoice ${invoice.invoiceNumber}`,
    `Date: ${new Date(invoice.createdAt).toLocaleString('en-IN')}`,
    `Payment: ${modeLabel}`,
    '',
    ...invoice.items.map(
      (it) => `• ${it.itemNameSnapshot} × ${it.quantity} = ${formatINR(it.lineTotalPaise)}`,
    ),
    '',
    `Subtotal: ${formatINR(invoice.subtotalPaise)} | GST: ${formatINR(invoice.taxPaise)}`,
    ...(invoice.discountPaise > 0 ? [`Discount: -${formatINR(invoice.discountPaise)}`] : []),
    `*Grand Total: ${formatINR(invoice.totalPaise)}*`,
    'Thank you for shopping with us!',
  ];
  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}
